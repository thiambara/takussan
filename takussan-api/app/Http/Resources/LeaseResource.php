<?php

namespace App\Http\Resources;

use App\Http\Controllers\Api\LeaseController;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Booking;
use App\Models\Enums\LeaseType;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\LeaseSignature;
use App\Models\User;
use App\Services\Booking\AvisAuClientSansCompte;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\GestesDuBail;
use App\Services\Lease\LandlordSignatory;
use App\Services\Lease\LeaseDefaults;
use App\Services\Lease\LeaseSignatureService;
use App\Services\Lease\LoyersManquants;
use App\Services\Lease\PartieDeLaRupture;
use App\Services\Lease\PrixDeVente;
use App\Services\Lease\RentReviewSchedule;
use App\Services\Lease\RentReviewService;
use App\Services\Lease\RepriseDuBail;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\MissingValue;
use Illuminate\Support\Arr;

class LeaseResource extends BaseResource
{
    private ?User $viewer = null;

    /**
     * TCK-2780, TCK-2803 — le bloc `tenant` : la décision du contrôleur, `inclus` (la requête porte
     * `include=tenant`) et `champs` (`fields[customers]`, ou `null` pour le bloc entier). `null` (aucune
     * décision : les gestes, la chaîne, les baux imbriqués) : le bloc n'est PAS rendu. Jamais l'état de
     * la relation : `LeasePolicy::view` et les services lisent `$lease->tenant`, ce qui la charge avant
     * le rendu — le `whenLoaded` d'avant rendait le locataire entier à qui ne l'avait pas demandé.
     *
     * @var array{inclus: bool, champs: list<string>|null}|null
     */
    private ?array $locataire = null;

    /**
     * TCK-2906 — les clés calculées par la fiche sur demande (`maintenance_summary`, `documents_count`,
     * `history_count`), posées par le contrôleur : absentes sans l'inclusion.
     *
     * @var array<string, mixed>
     */
    private array $calculs = [];

    /**
     * TCK-596 §4B — ce que l'utilisateur courant peut faire de la signature : les rôles pour
     * lesquels il signe, et s'il peut lancer la demande. Seulement sur le détail.
     */
    public function forViewer(?User $viewer): static
    {
        $this->viewer = $viewer;

        return $this;
    }

    /**
     * TCK-2780 — le locataire de la fiche, TCK-2803 — et de la liste : rendu sous `include=tenant`
     * seulement, et borné aux champs demandés ({@see CustomerResource::borneeAuxChamps()}).
     *
     * @param  list<string>|null  $champs
     */
    public function avecLocataire(bool $inclus, ?array $champs): static
    {
        $this->locataire = ['inclus' => $inclus, 'champs' => $champs];

        return $this;
    }

    /**
     * TCK-2906 — les clés calculées de la fiche ({@see LeaseController::show()}).
     *
     * @param  array<string, mixed>  $calculs
     */
    public function avecCalculs(array $calculs): static
    {
        $this->calculs = $calculs;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $data = [
            'id' => $this->id,
            'reference_number' => $this->reference_number,
            'property_id' => $this->property_id,
            'landlord_id' => $this->landlord_id,
            'tenant_id' => $this->tenant_id,
            'agency_id' => $this->agency_id,
            // TCK-595 (ADR-0049 §1) — le négociateur.
            'agent_id' => $this->agent_id,
            'booking_id' => $this->booking_id,
            'renewed_from_lease_id' => $this->renewed_from_lease_id,
            'type' => $this->type?->value,
            'status' => $this->status?->value,
            'start_date' => $this->calendarDate($this->start_date),
            'end_date' => $this->calendarDate($this->end_date),
            'renewal_date' => $this->calendarDate($this->renewal_date),
            'monthly_rent' => $this->monthly_rent !== null ? (float) $this->monthly_rent : null,
            // TCK-2679 — les charges mensuelles du bail ; nulles sur un bail antérieur.
            'monthly_charges' => $this->monthly_charges !== null ? (float) $this->monthly_charges : null,
            'sale_price' => $this->sale_price !== null ? (float) $this->sale_price : null,
            'currency' => $this->currency?->value,
            'deposit_amount' => $this->deposit_amount !== null ? (float) $this->deposit_amount : null,
            'deposit_refunded_amount' => $this->deposit_refunded_amount !== null ? (float) $this->deposit_refunded_amount : null,
            'deposit_retained_amount' => $this->deposit_retained_amount !== null ? (float) $this->deposit_retained_amount : null,
            'deposit_refunded_at' => $this->iso($this->deposit_refunded_at),
            'deposit_refund_reason' => $this->deposit_refund_reason,
            'commission_rate' => $this->commission_rate !== null ? (float) $this->commission_rate : null,
            // TCK-595 (ADR-0049 §2) — la base du grand livre. Elle était en base et jamais rendue : le
            // formulaire ne pouvait ni la montrer ni vérifier ce qu'il avait envoyé. verif-595 m6 — un
            // terme du mandat de l'agence, rendu à son seul personnel : ni au locataire, ni au bailleur.
            // ⚠ Pas de `when()` : les contrôleurs appellent `toArray()` directement, et la valeur
            // manquante sortirait sérialisée (`[]`) au lieu d'être retirée. La clé est ôtée plus bas.
            'commission_amount' => $this->commission_amount !== null ? (float) $this->commission_amount : null,
            'payment_frequency' => $this->payment_frequency?->value,
            // TCK-3568 (P304.06) — sur le détail, le jour et le préavis que le bail EXÉCUTE, colonnes vides
            // comprises ; une liste rend les colonnes : ses champs choisis peuvent ne pas les avoir lues.
            'payment_day' => $this->ditCeQuIlExecute() ? LeaseDefaults::jourDePaiement($this->resource) : $this->payment_day,
            'entry_month_billing' => $this->entry_month_billing?->value,
            // P133.04 (TCK-1381) — la pénalité de retard et son délai de grâce, que le renouvellement
            // reprend du bail d'origine : le dialogue de renouvellement les pré-remplit et les montre.
            'late_fee_percent' => $this->late_fee_percent !== null ? (float) $this->late_fee_percent : null,
            'late_fee_grace_days' => $this->late_fee_grace_days,
            // P302.01 (TCK-3552) — les clauses générales et particulières que la fiche déplie et que le
            // renouvellement reprend. Sur le détail seul, à qui lit déjà le contrat PDF (même règle, `view`).
            'terms' => $this->when($this->viewer !== null, fn (): ?string => $this->terms),
            'special_conditions' => $this->when($this->viewer !== null, fn (): ?string => $this->special_conditions),
            'signed_at' => $this->iso($this->signed_at),
            'terminated_at' => $this->iso($this->terminated_at),
            // TCK-090 — early termination workflow exposed for the dashboard
            // banner / countdown / cancel button. Kept inline rather than
            // gated behind whenLoaded() because the columns are always on
            // the row, so the round-trip cost is zero.
            'early_termination_requested_at' => $this->iso($this->early_termination_requested_at),
            'early_termination_requested_by' => $this->early_termination_requested_by,
            // TCK-3902 — la partie qui a demandé (`tenant`, `landlord`, `agency`), que le bandeau nomme : à la fiche seule.
            'early_termination_requested_by_party' => $this->when($this->viewer !== null,
                fn (): ?string => PartieDeLaRupture::demandeur($this->resource)),
            'early_termination_effective_date' => $this->calendarDate($this->early_termination_effective_date),
            'early_termination_penalty_amount' => $this->early_termination_penalty_amount !== null
                ? (float) $this->early_termination_penalty_amount
                : null,
            'early_termination_penalty_waived_at' => $this->iso($this->early_termination_penalty_waived_at),
            'early_termination_reason' => $this->early_termination_reason,
            'early_termination_invoice_id' => $this->early_termination_invoice_id,
            'notice_period_days' => $this->ditCeQuIlExecute()
                ? app(EarlyTerminationService::class)->resolveNoticeDays($this->resource)
                : $this->notice_period_days,
            // P98.05 — le nombre de mois que la résiliation exécutera (figé sur le bail, sinon le
            // réglage), pour l'estimation du dialogue de demande. Sur le détail seul (`forViewer`) :
            // à défaut de valeur figée, il lit le réglage de l'agence, une requête par bail.
            'early_termination_penalty_months' => $this->when($this->viewer !== null,
                fn (): int => app(EarlyTerminationService::class)->penaltyMonthsFor($this->resource)),
            // TCK-3863 — faux sans date de fin : l'écran dit « aucune indemnité » au lieu de ces mois.
            'early_termination_penalty_applies' => $this->when($this->viewer !== null,
                fn (): bool => app(EarlyTerminationService::class)->penaltyApplies($this->resource)),
            'property' => $this->whenLoaded('property', fn () => PropertyResource::make($this->property)),
            'tenant' => $this->when($this->locataire !== null && $this->locataire['inclus'], fn () => $this->tenant === null
                ? null
                : CustomerResource::make($this->tenant)->borneeAuxChamps($this->locataire['champs'])),
            'renewed_from' => $this->whenLoaded('renewedFrom', fn () => self::make($this->renewedFrom)),
            'renewals' => $this->whenLoaded('renewals', fn () => self::collection($this->renewals)),
            'renewals_count' => $this->whenCounted('renewals'),
            // TCK-596 §4B (ADR-0042) — le contrat figé et les preuves de consentement. Jamais l'IP ni
            // l'agent utilisateur : ce sont des pièces de preuve, pas des données d'écran.
            'contract_sha256' => $this->contract_sha256,
            'signature_requested_at' => $this->iso($this->signature_requested_at),
            'signatures' => $this->whenLoaded('signatures', fn () => $this->signatures
                ->sortBy('signed_at')
                ->values()
                ->map(fn (LeaseSignature $s): array => [
                    'id' => $s->id,
                    'role' => $s->role,
                    'method' => $s->method,
                    'signed_at' => $this->iso($s->signed_at),
                    'document_sha256' => $s->document_sha256,
                    'current' => $this->contract_sha256 !== null && $s->document_sha256 === $this->contract_sha256,
                    // TCK-2134 (P220.02) — `nameWithoutContact()` : jamais `''` pour un compte créé
                    // par téléphone. `null` reste réservé à une signature sans mandat.
                    'signer_name' => $s->relationLoaded('signer') ? $s->signer?->nameWithoutContact() : null,
                    'on_behalf_of_name' => $s->relationLoaded('onBehalfOf') ? $s->onBehalfOf?->nameWithoutContact() : null,
                    'otp_channel' => $s->otp_channel,
                ])
                ->all()),
            'can_sign_as' => $this->when($this->viewer !== null, fn (): array => $this->droits(['roles' => LeaseSignatureService::rolesFor($this->viewer, $this->resource)], lecteur: $this->viewer)['roles']),
            'can_request_signature' => $this->when($this->viewer !== null, fn (): bool => $this->droits(['oui' => GestesDuBail::bienEnPlace($this->resource) && GestesDuBail::refusDeConclure($this->resource) === null
                && $this->viewer->can('requestSignature', $this->resource)])['oui']),
            // VERIF-596 M1 — la voie papier : gestionnaire ET signataire possible pour le bailleur.
            'can_activate_on_paper' => $this->when($this->viewer !== null, fn (): bool => $this->droits(['oui' => GestesDuBail::signableSurPapier($this->resource) && GestesDuBail::refusDeConclure($this->resource) === null
                && $this->viewer->can('update', $this->resource)
                && LandlordSignatory::allows($this->viewer, $this->resource)])['oui']),
            // TCK-3783 (P327.09) — ce qui empêche de conclure ce brouillon (`lease.property_closed`), dit à qui le gère.
            'conclusion_refusal' => $this->when($this->viewer !== null && $this->viewer->can('update', $this->resource),
                fn (): ?string => GestesDuBail::refusDeConclure($this->resource)),
            // P152.02, TCK-3011 (ADR-0139) — chaque geste que l'API accepterait maintenant pour ce lecteur,
            // policy ET état compris ({@see GestesDuBail}) : la fiche n'y ajoute plus le statut.
            'abilities' => $this->when($this->viewer !== null, fn (): array => $this->droits(app(GestesDuBail::class)->pour($this->viewer, $this->resource), lecteur: $this->viewer)),
            'agency_suspension' => $this->when($this->viewer !== null, fn (): ?array => $this->agenceSuspendue($this->viewer)),
            // TCK-2764 — la candidature d'où le bail est tiré, et son statut, pour que le dialogue
            // d'abandon propose de la fermer par son geste (`reject` si `pending`, `cancel` si
            // `confirmed`). À qui peut abandonner seulement, sur le détail (`forViewer`) ; `null` quand
            // le bail n'est tiré d'aucune réservation.
            'origin_booking' => $this->when($this->viewer !== null && $this->viewer->can('abandon', $this->resource),
                fn (): ?array => $this->booking_id === null ? null : $this->candidatureDOrigine()),
            // TCK-2764 r1, puis 4a (décision du porteur du 2026-11-13) — un état des lieux ENGAGÉ sur le
            // brouillon (`Inventory::engage()` : sorti du brouillon, ou signé) refuse l'abandon
            // (`lease.abandon_has_inventory`) : la fiche remplace le geste par sa raison. Un brouillon
            // d'état des lieux jamais signé ne compte pas : il part avec le bail. Même lecteur que
            // `origin_booking`.
            'has_inventory' => $this->when($this->viewer !== null && $this->viewer->can('abandon', $this->resource),
                fn (): bool => $this->resource->inventories()->get()->contains(fn (Inventory $etat): bool => $etat->engage())),
            // TCK-2642 — le plafond de révision que CE bail exécute (figé au contrat, sinon le réglage de
            // son agence, sinon le global : `RentReviewService::maxPctFor`), pour la feuille de révision.
            // Sur le détail seul : le réglage d'agence se lit une fois par bail.
            'rent_review_cap_pct' => $this->when($this->viewer !== null,
                fn (): float => app(RentReviewService::class)->maxPctFor($this->resource)),
            // TCK-2906 — le jour où la révision devient possible ({@see RentReviewSchedule}, la règle du motif
            // `rent_review_open`) : passé sur un bail dont la révision est ouverte, nul sans révision possible
            // (bail terminé, vente, plafond figé à 0 %). Sur le détail seul : une requête par bail.
            'next_revision_date' => $this->when($this->viewer !== null && $this->resource instanceof Lease,
                fn (): ?string => $this->calendarDate(RentReviewSchedule::nextRevisionDate($this->resource))),
            // ADR-0152 (TCK-3756) — ce que l'agence a déclaré réglé avant Takussan, et la question à lui poser avant de faire
            // signer un bail déjà commencé (`null` : rien à demander).
            'settlement' => $this->when($this->viewer !== null, fn (): ?array => $this->settlement_declared_at === null ? null : [
                'rent_settled_until' => $this->calendarDate($this->rent_settled_until),
                'deposit_settled' => (bool) $this->deposit_settled,
                'arrears_rent' => $this->arrears_rent !== null ? (float) $this->arrears_rent : null,
                'declared_at' => $this->iso($this->settlement_declared_at),
            ]),
            'settlement_question' => $this->when($this->viewer !== null, fn (): ?array => RepriseDuBail::demandee($this->resource) ? [
                'months' => RepriseDuBail::moisPossibles($this->resource),
                'deposit' => RepriseDuBail::cautionDemandee($this->resource),
                'declared' => RepriseDuBail::dejaDeclaree($this->resource),
            ] : null),
            // ADR-0152 § 7 (TCK-3766) — pas de fenêtre de bienvenue. Dérivé de trois colonnes : une liste bornée qui ne les demande
            // pas toutes ne porte pas la clé, plutôt qu'une réponse fausse.
            'tenant_already_housed' => $this->when(
                Arr::has($this->resource->getAttributes(), ['start_date', 'signed_at', 'rent_settled_until']),
                fn (): bool => RepriseDuBail::dejaDansLesLieux($this->resource),
            ),
            // TCK-4062 (ADR-0174) — le prix d'une vente, ce qui en est versé, ce qui reste ; `null` pour une location.
            'sale_settlement' => $this->when($this->viewer !== null, fn (): ?array => PrixDeVente::etat($this->resource)),
            // ADR-0152 § 5 (TCK-3758) — les mois signalés sans loyer, à qui peut les émettre.
            'missing_rent_months' => $this->when($this->viewer !== null && $this->viewer->can('recordPayment', $this->resource),
                fn (): array => LoyersManquants::mois($this->resource)),
            'created_at' => $this->iso($this->created_at),
        ];

        // Le taux et le montant de commission sont des termes du mandat de l'agence : ni le
        // locataire ni le bailleur ne les lisent (le taux, décision du porteur du 2026-11-18).
        if (! $this->viewerIsAgencyStaff($request)) {
            unset($data['commission_amount'], $data['commission_rate']);
        }

        // TCK-2642 — les clés calculées pour la page par le contrôleur (`include=attention`,
        // `include=due_summary`) et les parties nommées (`include=landlord`, `include=agent`) :
        // absentes sans l'inclusion. Ajoutées ici et non par `when()` : la liste appelle `toArray()`.
        $data += $this->computedAndParties($request);
        $data += $this->calculs;

        // P21.06 (TCK-904) — le détail appelle `toArray()` directement, qui ne filtre pas les
        // `MissingValue` : une relation de renouvellement non chargée sortait en `{}`.
        foreach (['renewed_from', 'renewals', 'renewals_count'] as $key) {
            if ($data[$key] instanceof MissingValue) {
                unset($data[$key]);
            }
        }

        return $data;
    }

    /** TCK-3568 — le détail d'une location ; une vente garde ses colonnes, sans jour ni préavis prêté. */
    private function ditCeQuIlExecute(): bool
    {
        return $this->viewer !== null && $this->resource instanceof Lease && $this->resource->type !== LeaseType::Sale;
    }

    /**
     * TCK-2642 — `attention[]`, le résumé d'échéance, et les parties nommées par une projection fixe :
     * le bailleur (noms ; téléphone pour le personnel de l'agence du bail et pour le bailleur
     * lui-même, jamais pour le seul locataire, que l'agence sert), l'agent (noms ; téléphone pour le personnel de l'agence du bail — TCK-2906).
     *
     * @return array<string, mixed>
     */
    private function computedAndParties(Request $request): array
    {
        $lease = $this->resource;
        $out = [];
        if (! $lease instanceof Lease) {
            return $out;
        }

        if (($attention = $lease->attentionBlock()) !== null) {
            $out['attention'] = array_map(fn (array $entry): array => array_merge($entry, [
                'since' => $this->calendarDate($entry['since']),
            ], isset($entry['due_date']) ? ['due_date' => $this->calendarDate($entry['due_date'])] : []), $attention);
        }

        if (($due = $lease->dueSummary()) !== null) {
            $out['next_due'] = $due['next_due'] === null ? null
                : ['due_date' => $this->calendarDate($due['next_due']['due_date'])] + $due['next_due'];
            $out['overdue_count'] = $due['overdue_count'];
            $out['overdue_amount'] = $due['overdue_amount'];
            $out['late_fees_outstanding_amount'] = $due['late_fees_outstanding_amount'];
            // TCK-2915 — la date du prochain avis d'échéance (le rappel J-3), `null` sans avis à venir.
            $out['next_due_notice_date'] = isset($due['next_due_notice_date']) ? $this->calendarDate($due['next_due_notice_date']) : null;
        }

        if ($lease->relationLoaded('landlord')) {
            $viewer = $this->viewer ?? $request->user();
            $seesPhone = $viewer instanceof User
                && ($this->viewerIsAgencyStaff($request) || (int) $viewer->id === (int) $lease->landlord_id);
            $out['landlord'] = $this->party($lease->landlord, $seesPhone);
        }
        if ($lease->relationLoaded('agent')) {
            // TCK-2906 — le téléphone de l'agent responsable, au seul personnel de l'agence du bail (et au
            // super-admin) : jamais au locataire ni au bailleur, que l'agence sert par ses propres canaux.
            $out['agent'] = $this->party($lease->agent, $this->viewerIsAgencyStaff($request));
        }

        return $out;
    }

    /** @return array<string, mixed>|null */
    private function party(?User $user, bool $withPhone): ?array
    {
        if ($user === null) {
            return null;
        }

        return [
            'id' => $user->id,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'full_name' => $user->nameWithoutContact(),
            ...($withPhone ? ['phone' => $user->phone] : []),
        ];
    }

    /**
     * Le lecteur est-il du personnel de l'agence du bail (ou super-admin) ? Son agence de personnel se
     * lit une fois par requête, pas une fois par ligne d'une liste.
     */
    private function viewerIsAgencyStaff(Request $request): bool
    {
        $viewer = $this->viewer ?? $request->user();
        if (! $viewer instanceof User) {
            return false;
        }
        if ($viewer->agitEnConsole()) {
            return true;
        }

        $key = 'lease_resource.staff_agency_id.'.$viewer->id;
        if (! $request->attributes->has($key)) {
            $request->attributes->set($key, $viewer->staffAgencyId());
        }
        $staffAgencyId = $request->attributes->get($key);

        return $staffAgencyId !== null && $this->agency_id !== null && (int) $this->agency_id === $staffAgencyId;
    }

    /** @return array{id: int, status: string|null}|null */
    private function candidatureDOrigine(): ?array
    {
        $candidature = Booking::query()->with('customer')->whereKey($this->booking_id)->first(['id', 'status', 'customer_id']);

        return $candidature === null ? null : [
            'id' => $candidature->id,
            'status' => $this->enumValue($candidature->status),
            // TCK-3619 — le dialogue d'abandon ne promet au candidat que l'avis qui part.
            'customer_reach' => AvisAuClientSansCompte::joint($candidature),
        ];
    }
}
