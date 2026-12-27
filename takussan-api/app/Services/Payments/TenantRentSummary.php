<?php

namespace App\Services\Payments;

use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentProvider;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Lease\BauxEnCours;
use App\Services\Media\PublicPhotoUrl;
use App\Services\Messaging\MessagingReach;
use App\Services\Model\LeaseService;
use App\Services\Reporting\OverdueInstalment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * TCK-2649 (ADR-0100) — ce que le locataire connecté doit, en un seul montant, et ce qui le compose.
 *
 * `GET /api/me/rent-summary`. Avant : la page « Paiements » lisait l'historique deux fois et
 * additionnait elle-même ; une pénalité restant due sur un loyer payé n'entrait dans aucun dû, et
 * rien ne distinguait « aucune échéance émise » de « tout est payé ».
 *
 * - **`total_due`** : le reste dû des échéances de loyer ET de charges (TCK-2679,
 *   {@see LeaseService::SCHEDULED_PERIOD_TYPES}) échues ou dues aujourd'hui, PLUS toutes les
 *   pénalités restant dues, y compris sur un loyer payé (décision 8 du porteur, 2026-11-10). TCK-4058 —
 *   une régularisation ou une pénalité posée à la main y entre aussi : annoncée et relancée, elle
 *   laissait la page dire « à jour ». La
 *   caution n'y est pas : elle n'est pas un terme périodique.
 * - **`parts.payable_online`** : la somme de `PaymentGatewayService::amountDue()` des échéances qui
 *   se paient en ligne — payables ET dont l'agence a un fournisseur actif, la porte du lien de
 *   paiement (`PublicPaymentLinkController`). La règle n'est pas réinventée : `amountDue` décide si
 *   la pénalité est encaissée en ligne. `payable_at_agency` est le reste : la somme des deux parts
 *   vaut `total_due` au centime. TCK-4065 — une autre devise suit dans `other_currencies`, jamais additionnée.
 * - **`schedule_state`** : `due` s'il reste quelque chose ; sinon `none` si un bail en cours n'a
 *   AUCUNE échéance de loyer non annulée (une caution seule n'est pas un échéancier, TCK-957) ;
 *   sinon `up_to_date`. Sans bail du tout : `null`.
 * - Les `items[]` portent des codes et des données, jamais un libellé : le front possède le texte.
 *
 * Un même compte a une fiche client par agence : toutes sont lues, comme le tableau de bord
 * (`DashboardTenantService`).
 */
final class TenantRentSummary
{
    /** TCK-4058 — ce que l'agence réclame au locataire ; la caution, argent détenu, reste à part. */
    private const DUS = [...LeaseService::SCHEDULED_PERIOD_TYPES, LeasePaymentType::Regularization->value, LeasePaymentType::Penalty->value];

    public function __construct(private readonly PaymentGatewayService $gateway) {}

    /** @return array<string, mixed> */
    public function for(User $user): array
    {
        $customerIds = Customer::query()->where('user_id', $user->id)->pluck('id')->all();
        $today = OverdueInstalment::today();

        $leases = $customerIds === [] ? collect() : Lease::query()
            ->whereIn('tenant_id', $customerIds)
            // TCK-3786 — « Mon logement » et le loyer sont ceux d'une location : une vente n'a ni l'un ni l'autre.
            ->locations()
            // TCK-2851 — la carte « Mon logement » : la photo (`media`), le lieu (`address`), l'agent.
            ->with(['agency', 'property:id,title,agency_id', 'property.media', 'property.address', 'agent'])
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get();
        $ongoing = $leases->filter(fn (Lease $l) => $l->estUneLocationEnCours())->values();

        $dues = $this->owedDues($customerIds, $today);
        $fees = $this->outstandingFees($customerIds);

        $items = [];
        /** @var array<string, array{total_due: float, payable_online: float}> $parDevise TCK-4065 — chaque devise à part */
        $parDevise = [];
        /** @var array<int, float> $owedBy bail → reste dû ; $onlineBy → sa part en ligne (TCK-4077) */
        $owedBy = [];
        $onlineBy = [];
        foreach ($dues as $due) {
            $isOnline = $this->payableOnline($due);
            $remaining = (float) $due->remaining_amount;
            $devise = $due->currency?->value ?? Currency::default()->value;
            $parDevise[$devise] ??= ['total_due' => 0.0, 'payable_online' => 0.0];
            $parDevise[$devise]['total_due'] += $remaining;
            $owedBy[$due->lease_id] = ($owedBy[$due->lease_id] ?? 0.0) + $remaining;
            if ($isOnline) {
                // `amountDue` = le reste dû, plus la pénalité quand l'agence l'encaisse en ligne.
                $amount = (float) $this->gateway->amountDue($due);
                $parDevise[$devise]['payable_online'] += $amount;
                $onlineBy[$due->lease_id] = ($onlineBy[$due->lease_id] ?? 0.0) + $amount;
            }
            $items[] = $this->item($due, $due->payment_type->value, $remaining, $isOnline);
        }
        foreach ($fees as $due) {
            $fee = $due->lateFeeOutstanding();
            $devise = $due->currency?->value ?? Currency::default()->value;
            $parDevise[$devise] ??= ['total_due' => 0.0, 'payable_online' => 0.0];
            $parDevise[$devise]['total_due'] += $fee;
            $owedBy[$due->lease_id] = ($owedBy[$due->lease_id] ?? 0.0) + $fee;
            $items[] = $this->item($due, 'late_fee', $fee, $this->payableOnline($due) && $this->gateway->lateFeeIncluded($due));
        }

        foreach ($parDevise as $devise => $du) {
            $enLigne = round(min($du['payable_online'], $du['total_due']), 2);
            $parDevise[$devise] = ['total_due' => $du['total_due'], 'payable_online' => $enLigne, 'payable_at_agency' => round($du['total_due'] - $enLigne, 2)];
        }
        $scheduleState = $this->scheduleState($leases, $ongoing, $parDevise !== []);
        // TCK-4077 — « premier loyer pas encore programmé » parle du bail SANS échéancier, pas du plus récent.
        $lease = ($scheduleState === 'none' ? $ongoing->first(fn (Lease $l) => $this->withoutSchedule($l)) : null)
            ?? $ongoing->first() ?? $leases->first();
        $next = $this->nextRent($customerIds, $today);
        // TCK-4077 — les moyens en ligne sont ceux de l'échéance que l'accueil propose de payer.
        $payable = $dues->first(fn (LeasePayment $due) => $this->payableOnline($due))?->lease_id ?? $next['lease_id'] ?? null;

        // TCK-4065 — la devise du bail montré, sauf s'il ne doit rien et qu'un autre, d'une autre devise, doit.
        $currency = self::deviseDuDu($parDevise, $lease?->currency?->value);

        return [
            'currency' => $currency,
            'total_due' => AmountsByCurrency::of($parDevise, (string) $currency, 'total_due'),
            'parts' => [
                'payable_online' => AmountsByCurrency::of($parDevise, (string) $currency, 'payable_online'),
                'payable_at_agency' => AmountsByCurrency::of($parDevise, (string) $currency, 'payable_at_agency'),
            ],
            ...AmountsByCurrency::others($parDevise, (string) $currency, ['total_due', 'payable_online', 'payable_at_agency']),
            'items' => $items,
            'next_rent' => $next,
            'schedule_state' => $scheduleState,
            'lease' => $lease === null ? null : [
                'id' => $lease->id,
                'reference_number' => $lease->reference_number,
                'status' => $lease->status?->value,
                'monthly_rent' => $lease->monthly_rent !== null ? (float) $lease->monthly_rent : null,
                'monthly_charges' => $lease->monthly_charges !== null ? (float) $lease->monthly_charges : null,
                'currency' => $lease->currency?->value,
                // TCK-2851 — jusqu'à quand court le bail ; TCK-4060 — en préavis, la date de sortie.
                'end_date' => BauxEnCours::finEffective($lease)?->toDateString(),
                'property' => $lease->property ? [
                    'id' => $lease->property->id,
                    'title' => $lease->property->title,
                    // TCK-2851 — la photo par le seul chemin des URL publiques (`ConversationContextResource`),
                    // et le lieu en quartier et ville, jamais la rue.
                    'cover_url' => self::coverUrl($lease->property),
                    'address_line' => self::addressLine($lease->property),
                ] : null,
                'agent' => $this->agent($lease),
                'agency' => $lease->agency ? [
                    'id' => $lease->agency->id,
                    'name' => $lease->agency->name,
                    'phone' => $lease->agency->phone,
                ] : null,
            ],
            'offline_payment' => OfflinePaymentMeans::of($lease?->agency),
            // TCK-2851 — les moyens EN LIGNE ouverts pour l'agence et la devise du bail, par la règle de
            // la passerelle (`availableProviders`), sans attendre une échéance due.
            'online_means' => $this->onlineMeans($leases->firstWhere('id', $payable) ?? $lease),
            'agencies' => $this->agencies($leases, $ongoing, $owedBy, $onlineBy),
        ];
    }

    /**
     * TCK-4077 — le dû agence par agence : le montant à régler chez CHACUNE et ses propres moyens hors
     * ligne. `offline_payment`, au premier niveau, est celui du seul bail montré : un locataire de deux
     * agences y lisait le total des deux avec le numéro Wave d'une seule.
     *
     * @param  Collection<int, Lease>  $leases
     * @param  Collection<int, Lease>  $ongoing
     * @param  array<int, float>  $owedBy
     * @param  array<int, float>  $onlineBy
     * @return list<array<string, mixed>>
     */
    private function agencies(Collection $leases, Collection $ongoing, array $owedBy, array $onlineBy): array
    {
        return $leases
            ->filter(fn (Lease $lease) => $lease->agency !== null)
            ->groupBy('agency_id')
            ->map(function (Collection $group) use ($ongoing, $owedBy, $onlineBy): array {
                $agency = $group->first()->agency;
                $ids = $group->pluck('id')->map(fn ($id) => (int) $id)->values()->all();
                $parDevise = [];
                foreach ($group->groupBy(fn (Lease $l): string => ($l->currency ?? Currency::default())->value) as $devise => $baux) {
                    $desBaux = array_flip($baux->modelKeys());
                    $owed = array_sum(array_intersect_key($owedBy, $desBaux));
                    if ($owed > 0) {
                        $parDevise[$devise]['payable_at_agency'] = round($owed - min(array_sum(array_intersect_key($onlineBy, $desBaux)), $owed), 2);
                    }
                }
                $devise = self::deviseDuDu($parDevise, $group->first()->currency?->value);

                return [
                    'id' => $agency->id,
                    'name' => $agency->name,
                    'phone' => $agency->phone,
                    'lease_ids' => $ids,
                    'ongoing' => $ongoing->whereIn('id', $ids)->isNotEmpty(),
                    'currency' => $devise,
                    'payable_at_agency' => AmountsByCurrency::of($parDevise, (string) $devise, 'payable_at_agency'),
                    ...AmountsByCurrency::others($parDevise, (string) $devise, ['payable_at_agency']),
                    'offline_payment' => OfflinePaymentMeans::of($agency),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * La devise où se dit d'abord un dû : `$voulue` si elle doit quelque chose ou si rien n'est dû, sinon la première qui doit.
     *
     * @param  array<string, mixed>  $parDevise
     */
    private static function deviseDuDu(array $parDevise, ?string $voulue): ?string
    {
        return $parDevise === [] || isset($parDevise[$voulue ?? '']) ? $voulue : (string) array_key_first($parDevise);
    }

    /**
     * TCK-2851 — la photo de couverture d'un bien, comme la vignette de la messagerie
     * (`ConversationContextResource`) : jamais l'original, filigrane respecté.
     */
    public static function coverUrl(Property $property): ?string
    {
        $media = $property->getFirstMedia('photos');

        return $media !== null
            ? PublicPhotoUrl::upTo($media, 'preview', fn () => $property->requiresWatermark())
            : null;
    }

    /** TCK-2851 — « quartier, ville » : ce que l'annonce publique dit déjà du lieu, jamais la rue. */
    public static function addressLine(Property $property): ?string
    {
        $address = $property->address;
        if ($address === null) {
            return null;
        }
        $line = implode(', ', array_filter(
            [trim((string) $address->neighborhood), trim((string) $address->city)],
            fn (string $part) => $part !== '',
        ));

        return $line !== '' ? $line : null;
    }

    /**
     * TCK-2851 — l'agent du bail, s'il est encore personnel actif de l'agence du bail
     * ({@see PersonnelDeLAgence::estPersonnel()}) : son nom et son avatar, JAMAIS son téléphone ni
     * son courriel — le locataire lui écrit par la messagerie ({@see MessagingReach}, règle 5).
     *
     * @return array{user_id: int, name: string, avatar_url: ?string}|null
     */
    private function agent(Lease $lease): ?array
    {
        $agent = $lease->agent;
        if ($agent === null || ! PersonnelDeLAgence::estPersonnel($agent, $lease->agency_id)) {
            return null;
        }

        return [
            'user_id' => (int) $agent->id,
            'name' => $agent->full_name,
            'avatar_url' => $agent->avatarUrl(),
        ];
    }

    /**
     * TCK-2851 — les fournisseurs que la passerelle accepterait pour une échéance de ce bail (agence et
     * devise du bail) : la règle de {@see PaymentGatewayService::availableProviders()}, lue sur une
     * échéance non enregistrée. Des codes (`wave`, `orange_money`…) ; sans bail, aucun.
     *
     * @return list<string>
     */
    private function onlineMeans(?Lease $lease): array
    {
        if ($lease === null) {
            return [];
        }
        $probe = new LeasePayment(['currency' => $lease->currency]);
        $probe->setRelation('lease', $lease);

        return array_map(
            static fn (PaymentProvider $provider): string => $provider->value,
            $this->gateway->availableProviders($probe),
        );
    }

    /**
     * Les échéances réclamées ({@see DUS}), échues ou dues aujourd'hui, avec un reste.
     *
     * @param  list<int>  $customerIds
     * @return Collection<int, LeasePayment>
     */
    private function owedDues(array $customerIds, string $today): Collection
    {
        if ($customerIds === []) {
            return collect();
        }

        return $this->ofTenant(CollectedPayments::leaseOwed(), $customerIds)
            ->whereIn('lease_payments.payment_type', self::DUS)
            ->whereDate('lease_payments.due_date', '<=', $today)
            ->orderBy('lease_payments.due_date')
            ->orderBy('lease_payments.id')
            ->get()
            ->filter(fn (LeasePayment $p) => (float) $p->remaining_amount > 0)
            ->values();
    }

    /**
     * Les pénalités restant dues, sur toute échéance du locataire, payée ou non.
     *
     * @param  list<int>  $customerIds
     * @return Collection<int, LeasePayment>
     */
    private function outstandingFees(array $customerIds): Collection
    {
        if ($customerIds === []) {
            return collect();
        }

        return $this->ofTenant(CollectedPayments::lateFeesOutstanding(), $customerIds)
            ->orderBy('lease_payments.due_date')
            ->orderBy('lease_payments.id')
            ->get()
            ->filter(fn (LeasePayment $p) => $p->lateFeeOutstanding() > 0)
            ->values();
    }

    /**
     * Les échéances des baux du locataire (bail non supprimé), relations de la passerelle chargées.
     *
     * @param  Builder<LeasePayment>  $query
     * @param  list<int>  $customerIds
     * @return Builder<LeasePayment>
     */
    private function ofTenant($query, array $customerIds)
    {
        return $query
            ->select('lease_payments.*')
            ->whereHas('lease', fn ($q) => $q->whereIn('tenant_id', $customerIds))
            ->with(['lease.agency', 'lease.property:id,title']);
    }

    /** La porte du paiement en ligne, celle du lien de paiement : payable, et un fournisseur actif. */
    private function payableOnline(LeasePayment $due): bool
    {
        return $this->gateway->isPayable($due) && $this->gateway->availableProviders($due) !== [];
    }

    /** @return array<string, mixed> */
    private function item(LeasePayment $due, string $kind, float $amount, bool $online): array
    {
        return [
            'kind' => $kind,
            'lease_payment_id' => $due->id,
            'lease_id' => $due->lease_id,
            // TCK-4077 — de quel logement : deux baux rendent deux « Loyer de novembre ».
            'property_title' => $due->lease?->property?->title,
            'payment_type' => $due->payment_type?->value,
            'due_date' => $due->due_date?->toDateString(),
            'period_start' => $due->period_start?->toDateString(),
            'period_end' => $due->period_end?->toDateString(),
            'amount' => round($amount, 2),
            'currency' => $due->currency?->value,
            'days_late' => OverdueInstalment::daysLate($due),
            'payable_online' => $online,
        ];
    }

    /**
     * Le prochain loyer pas encore échu : sa date, son reste (`amount`) et les charges appelées le
     * même jour sur le même bail (`charges_amount`, TCK-2679), à part — le paiement en ligne d'une
     * échéance ne règle que celle-là.
     *
     * @param  list<int>  $customerIds
     * @return array<string, mixed>|null
     */
    private function nextRent(array $customerIds, string $today): ?array
    {
        if ($customerIds === []) {
            return null;
        }

        $rent = $this->ofTenant(CollectedPayments::leaseOwed(), $customerIds)
            ->where('lease_payments.payment_type', LeasePaymentType::Rent->value)
            ->whereDate('lease_payments.due_date', '>', $today)
            ->orderBy('lease_payments.due_date')
            ->orderBy('lease_payments.id')
            ->first();
        if ($rent === null) {
            return null;
        }

        $charges = LeasePayment::query()
            ->where('lease_id', $rent->lease_id)
            ->where('payment_type', LeasePaymentType::Charges->value)
            ->whereIn('status', CollectedPayments::owedStatusValues())
            ->whereDate('due_date', $rent->due_date->toDateString())
            ->get()
            ->sum(fn (LeasePayment $p) => (float) $p->remaining_amount);

        return [
            'lease_id' => $rent->lease_id,
            'lease_payment_id' => $rent->id,
            'due_date' => $rent->due_date->toDateString(),
            'amount' => (float) $rent->remaining_amount,
            'charges_amount' => round((float) $charges, 2),
            'currency' => $rent->currency?->value,
            'payable_online' => $this->payableOnline($rent),
        ];
    }

    /**
     * @param  Collection<int, Lease>  $leases
     * @param  Collection<int, Lease>  $ongoing
     */
    private function scheduleState(Collection $leases, Collection $ongoing, bool $du): ?string
    {
        if ($du) {
            return 'due';
        }
        if ($leases->isEmpty()) {
            return null;
        }

        return $ongoing->contains(fn (Lease $lease) => $this->withoutSchedule($lease)) ? 'none' : 'up_to_date';
    }

    /** Aucune échéance de loyer non annulée : le premier loyer de ce bail n'est pas programmé. */
    private function withoutSchedule(Lease $lease): bool
    {
        return ! $lease->payments()
            ->where('payment_type', LeasePaymentType::Rent->value)
            ->where('status', '!=', PaymentStatus::Cancelled->value)
            ->exists();
    }
}
