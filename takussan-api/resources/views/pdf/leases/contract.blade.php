@extends('pdf.layouts.base')

@php
    // Expected variables:
    //   $lease, $landlord, $tenant, $property, $agency, $guarantors (collection|array)
    // TCK-084 — currency follows the lease (locked at signature) with the
    // agency's current currency as a fallback for legacy rows.
    $currency = $lease->currency ?? $agency?->currency ?? 'XOF';
    $guarantors = $guarantors ?? collect();
    $start = $lease->start_date?->translatedFormat('d/m/Y') ?? '—';
    $end = $lease->end_date?->translatedFormat('d/m/Y') ?? 'indéterminée';
    // TCK-596 (VERIF-596 M2, ADR-0042 §1) — le contrat signé imprime TOUT ce que le bail exécute
    // après activation : chaque colonne de `Lease::CONTRACT_PRINTED_TERMS` a sa ligne ici, et
    // `LeaseContractTermsTest` rougit si l'une manque. Le préavis et l'indemnité de résiliation
    // anticipée sont ceux que `EarlyTerminationService` appliquera.
    $typeLabels = [
        'residential_rent' => 'Bail d\'habitation',
        'commercial_rent' => 'Bail commercial',
        'seasonal_rent' => 'Location saisonnière',
        'sale' => 'Vente',
    ];
    // TCK-3784 (P326.08, ADR-0151 § 7) — une vente a ses mots, et aucune ligne de location (loyer, durée, préavis…).
    // Les directives qui les encadrent sont en colonne 0 : le rendu d'une location garde ses octets.
    $vente = ($lease->type?->value ?? $lease->type) === \App\Models\Enums\LeaseType::Sale->value;
    $frequencyLabels = ['monthly' => 'Mensuelle', 'quarterly' => 'Trimestrielle', 'yearly' => 'Annuelle'];
    $typeValue = $lease->type?->value ?? $lease->type;
    $frequencyValue = $lease->payment_frequency?->value ?? $lease->payment_frequency ?? 'monthly';
    $earlyTermination = app(\App\Services\Lease\EarlyTerminationService::class);
    $noticeDays = $earlyTermination->resolveNoticeDays($lease);
    // TCK-3568 — le jour que l'échéancier appliquera, y compris quand la colonne est vide.
    $paymentDay = \App\Services\Lease\LeaseDefaults::jourDePaiement($lease);
    // VERIF-596 passe 2 (N1) — les valeurs FIGÉES sur le bail avec le contrat, celles que
    // `computePenalty` et `RentReviewService` exécuteront ; le réglage seulement si elles manquent.
    $penaltyMonths = $earlyTermination->penaltyMonthsFor($lease);
    $rentReviewMaxPct = app(\App\Services\Lease\RentReviewService::class)->maxPctFor($lease);
    // TCK-2794 — groupé comme tout nombre rendu (U+00A0, jamais l'espace ordinaire, sécable).
    $number = fn ($value) => \App\Services\Formatting\CurrencyFormatter::nombre((float) $value, 'fr', 0, 2);
@endphp

@section('content')
    <h1>{{ $vente ? 'Contrat de vente' : 'Contrat de bail' }}</h1>
    {{-- TCK-2906 — l'aperçu (bail en mémoire, sans référence ni id) le dit au lieu d'imprimer « LS- ». --}}
    <p class="muted">Référence : {{ $lease->reference_number ?? ($lease->id !== null ? 'LS-'.$lease->id : ($vente ? 'aperçu, contrat non encore créé' : 'aperçu, bail non encore créé')) }}</p>

    <h2>Parties</h2>
    <table class="kv">
        <tr>
            <th>{{ $vente ? 'Vendeur' : 'Bailleur' }}</th>
            <td>
                {{-- P234.06 (TCK-2315) — une société en tête, la personne en dessous (TCK-1323). --}}
                @if ($landlord_company ?? null)
                    {{ $landlord_company }}
                    <div class="muted">{{ trim(($landlord->first_name ?? '').' '.($landlord->last_name ?? '')) ?: $landlord->email ?? '—' }}</div>
                @else
                    {{ trim(($landlord->first_name ?? '').' '.($landlord->last_name ?? '')) ?: $landlord->email ?? '—' }}
                @endif
                @if ($landlord->email ?? false)
                    <div class="muted">{{ $landlord->email }}</div>
                @endif
            </td>
        </tr>
        <tr>
            <th>{{ $vente ? 'Acheteur' : 'Locataire' }}</th>
            <td>
                {{-- TCK-2718 — une fiche sans nom : l'e-mail, puis le téléphone, puis « — ». La ligne
                     de détail ne répète pas ce que le repli imprime déjà en nom. --}}
                @php($nomDuLocataire = \App\Services\Pdf\PrintedName::of($tenant))
                {{ $nomDuLocataire }}
                @if (($tenant->email ?? false) && $tenant->email !== $nomDuLocataire)
                    <div class="muted">{{ $tenant->email }}</div>
                @endif
            </td>
        </tr>
        @if ($agency)
        <tr>
            <th>Agence</th>
            <td>{{ $agency->name }}</td>
        </tr>
        @endif
    </table>

    <h2>{{ $vente ? 'Bien vendu' : 'Bien loué' }}</h2>
    <table class="kv">
        <tr>
            <th>Adresse</th>
            <td>{{ $property->address?->full_address ?? $property->title ?? 'Bien n°'.$property->id }}</td>
        </tr>
        @if ($property->title ?? false)
        <tr>
            <th>Désignation</th>
            <td>{{ $property->title }}</td>
        </tr>
        @endif
    </table>

    <h2>Nature du contrat</h2>
    <table class="kv">
        <tr>
            <th>Type</th>
            <td>{{ $typeLabels[$typeValue] ?? $typeValue ?? '—' }}</td>
        </tr>
    </table>

    <h2>Conditions financières</h2>
    <table class="kv">
        @if ($vente && $lease->sale_price !== null)
        <tr>
            <th>Prix de vente</th>
            <td class="amount"><strong>@currency($lease->sale_price, $currency)</strong></td>
        </tr>
        @endif
@if ($vente)
@if ((float) $lease->deposit_amount > 0)
        <tr>
            <th>Acompte</th>
            <td class="amount">@currency($lease->deposit_amount, $currency)</td>
        </tr>
@endif
@else
        <tr>
            <th>Loyer mensuel</th>
            <td class="amount"><strong>@currency($lease->monthly_rent, $currency)</strong></td>
        </tr>
{{-- TCK-2679 — rendue seulement quand les charges sont posées. Directives en colonne 0, commentaire sur
     la ligne du @if : sans charges, le HTML rendu est octet pour octet celui d'avant (mesuré). --}}@if ($lease->monthly_charges !== null && (float) $lease->monthly_charges > 0)
        <tr>
            <th>Charges mensuelles</th>
            <td class="amount">@currency($lease->monthly_charges, $currency)</td>
        </tr>
@endif
        <tr>
            <th>Dépôt de garantie (caution)</th>
            <td class="amount">@currency($lease->deposit_amount, $currency)</td>
        </tr>
        <tr>
            <th>Fréquence de paiement</th>
            <td>{{ $frequencyLabels[$frequencyValue] ?? $frequencyValue }}</td>
        </tr>
        <tr>
            <th>Jour de paiement</th>
            <td>{{ $paymentDay ?? '—' }}</td>
        </tr>
@if ($lease->entry_month_billing !== null)
        <tr>
            <th>Mois d'entrée</th>
            <td>{{ $lease->entry_month_billing->label() }}</td>
        </tr>
@endif
        <tr>
            <th>Pénalité de retard</th>
            <td>
                @if ($lease->late_fee_percent !== null && (float) $lease->late_fee_percent > 0)
                    {{ $number($lease->late_fee_percent) }} % de l'échéance impayée,
                    après un délai de grâce de {{ (int) ($lease->late_fee_grace_days ?? 0) }} jour(s)
                @else
                    Aucune (délai de grâce : {{ (int) ($lease->late_fee_grace_days ?? 0) }} jour(s))
                @endif
            </td>
        </tr>
@endif
    </table>

@if ($vente)
    <h2>Date</h2>
    <table class="kv">
        <tr>
            <th>Date de la vente</th>
            <td>{{ $start }}</td>
        </tr>
    </table>
@else
    <h2>Durée</h2>
    <table class="kv">
        <tr>
            <th>Début</th>
            <td>{{ $start }}</td>
        </tr>
        <tr>
            <th>Fin</th>
            <td>{{ $end }}</td>
        </tr>
        @if ($lease->renewal_date !== null)
        <tr>
            <th>Date de renouvellement</th>
            <td>{{ $lease->renewal_date->translatedFormat('d/m/Y') }}</td>
        </tr>
        @endif
        <tr>
            <th>Préavis de résiliation anticipée</th>
            {{-- TCK-2906 — un préavis en mois ronds (multiple de 30 jours) se dit aussi en mois : « 90 jours (3 mois) ». --}}
            <td>{{ $noticeDays }} jour(s)@if ($noticeDays % 30 === 0) ({{ intdiv($noticeDays, 30) }} mois)@endif</td>
        </tr>
        <tr>
            <th>Indemnité de résiliation anticipée</th>
            {{-- TCK-3863 — sans date de fin, le service n'en facture aucune. --}}
            <td>{{ $earlyTermination->penaltyApplies($lease) ? $penaltyMonths.' mois de loyer au plus, dans la limite des mois restant à courir' : "Aucune : bail sans date de fin, seul le préavis s'applique" }}</td>
        </tr>
        <tr>
            <th>Révision du loyer</th>
            <td>Variation de {{ $number($rentReviewMaxPct) }} % au plus du loyer en vigueur, à chaque révision</td>
        </tr>
    </table>
@endif

    @if (count($guarantors) > 0)
        <h2>Garants</h2>
        <table class="data">
            <thead>
                <tr>
                    <th>Nom</th>
                    <th>Contact</th>
                    <th>Rôle</th>
                </tr>
            </thead>
            <tbody>
                @foreach ($guarantors as $g)
                    @php($nomDuGarant = \App\Services\Pdf\PrintedName::of($g))
                    @php($contactsDuGarant = array_values(array_filter([$g->email ?? null, $g->phone ?? null], fn ($c) => $c && $c !== $nomDuGarant)))
                    <tr>
                        <td>{{ $nomDuGarant }}</td>
                        <td>
                            @foreach ($contactsDuGarant as $contact)@if (! $loop->first)<br>@endif{{ $contact }}@endforeach
                        </td>
                        <td>{{ $g->pivot->role ?? $g->role ?? '—' }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @if ($lease->terms ?? false)
        <h2>Conditions générales</h2>
        <p>{{ $lease->terms }}</p>
    @endif

    @if ($lease->special_conditions ?? false)
        <h2>Conditions particulières</h2>
        <p>{{ $lease->special_conditions }}</p>
    @endif

    <h2>Signatures</h2>
    <table class="kv">
        <tr>
            <th>{{ $vente ? 'Le vendeur' : 'Le bailleur' }}</th>
            <td style="height: 60px;"></td>
        </tr>
        <tr>
            <th>{{ $vente ? "L'acheteur" : 'Le locataire' }}</th>
            <td style="height: 60px;"></td>
        </tr>
    </table>
@endsection
