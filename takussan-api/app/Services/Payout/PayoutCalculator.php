<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Enums\TaskStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\PlatformPayout;
use App\Models\ServiceProviderBill;
use App\Services\Billing\PlatformPayoutService;
use App\Services\Booking\BookingRefundTaskService;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/**
 * TCK-594 (ADR-0039 §3) — LE calcul d'un reversement au bailleur. Préparation, création et relevé de
 * gérance l'empruntent ; aucun ne le réécrit.
 *
 * Le brut n'est jamais une saisie : il se lit sur les pièces encaissées. Les règles :
 *
 *  - **Loyers** : `LeasePayment` `paid`, de type `rent`, `charges`, `penalty` ou `regularization`.
 *    Une pièce remboursée en partie reste `paid` et compte pour `montant − refund_amount` (TCK-1214).
 *    `deposit` et `deposit_refund` sont exclus — la caution n'appartient pas au bailleur.
 *  - **Prix d'une vente** (P362.02, ADR-0174, point 6) : l'acompte et les parts du prix, une fois la vente conclue, au taux de
 *    SA commission ({@see self::whereReversable()}, {@see self::tauxDuBail()}).
 *  - **Séjours** : `BookingPayment` `paid`, de type `deposit` (l'acompte du séjour) ou `advance`.
 *    `fee` est exclu — ce sont les frais de l'agence.
 *  - **Commission** : taux du bail, à défaut celui de l'agence, appliqué LIGNE PAR LIGNE et arrondi à
 *    l'unité de la devise (`Currency::decimalPlaces()`, 0 pour XOF). Le montant reste décimal : la
 *    conversion ×100 n'a lieu qu'à la frontière d'un pilote (principe n° 3).
 *  - **Frais** : factures d'intervention `validated`, refacturables, non encore imputées.
 *  - Une pièce déjà rattachée à un reversement n'est plus éligible : les pivots portent un index
 *    unique, et un reversement `cancelled` ou `failed` les détache.
 *  - Une pièce soldée par la plateforme n'est reversable qu'une fois son `PlatformPayout` `paid`
 *    (TCK-2064), hors agence `individual` : {@see self::exceptAwaitingPlatform()}.
 *  - **Pénalités de retard réglées** (P206.01, ADR-0039, amendement du 2026-10-24, point 6) : une
 *    ligne propre, au mois de `late_fee_paid_at`, au taux du bail ; éligibles tant que
 *    `late_fee_payout_id` est nul : {@see self::lateFees()}.
 *  - **Sommes reçues par le bailleur lui-même** (ADR-0159, point 2) : jamais éligibles, ni au brut. `$recuesParLeBailleur`
 *    les lit seules, pour la ligne « reçu par vous » ({@see EncaissementDuBailleur}).
 *  - **Factures du bailleur** (P355.01, P355.04, ADR-0039, dernier amendement du 2026-12-26) : l'indemnité de départ
 *    anticipé réglée, au taux du bail, et la part retenue sur la caution, sans commission, chacune sur sa ligne :
 *    {@see self::leaseInvoices()}.
 */
final class PayoutCalculator
{
    /** @var list<LeasePaymentType> */
    public const LEASE_TYPES = [
        LeasePaymentType::Rent,
        LeasePaymentType::Charges,
        LeasePaymentType::Penalty,
        LeasePaymentType::Regularization,
    ];

    /** @var list<LeasePaymentType> l'argent d'une vente, au vendeur une fois la vente conclue (ADR-0174, point 6) */
    public const SALE_TYPES = [
        LeasePaymentType::Deposit,
        LeasePaymentType::SalePrice,
    ];

    /** Ce que {@see self::tauxDuBail()} lit du bail, avec ce que les lignes en disent. */
    public const BAIL = 'lease:id,reference_number,property_id,commission_rate,agency_id,landlord_id,held_by_agency,type,sale_price,commission_amount';

    /** @var list<BookingPaymentType> */
    public const BOOKING_TYPES = [
        BookingPaymentType::Deposit,
        BookingPaymentType::Advance,
    ];

    /**
     * Les loyers encaissés d'un bailleur dans une agence. Sans période : toute pièce éligible.
     *
     * @return Builder<LeasePayment>
     */
    public function leasePayments(int $agencyId, int|array $landlordId, ?CarbonInterface $from = null, ?CarbonInterface $to = null, bool $onlyUnpaidOut = true, bool $orPaidOut = false, bool $recuesParLeBailleur = false): Builder
    {
        $query = LeasePayment::query()
            ->select('lease_payments.*')
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->where('leases.agency_id', $agencyId)
            ->where(fn (Builder $q) => $this->whereLandlord($q, 'leases.landlord_id', $landlordId))
            ->where(fn (Builder $q) => $this->paidOrPaidOut($q, 'lease_payments', 'payout_lease_payment', 'lease_payment_id', $orPaidOut))
            ->where(fn (Builder $q) => $this->whereReversable($q))
            ->whereNotNull('lease_payments.paid_at')
            ->where('lease_payments.received_by_landlord', $recuesParLeBailleur)
            ->with(self::BAIL);
        $this->horsPiecesGardees($query, 'leases', 'landlord_id', $agencyId, $landlordId, $onlyUnpaidOut);

        $this->period($query, 'lease_payments.paid_at', $from, $to);

        if ($onlyUnpaidOut) {
            $query->whereNotExists(fn ($q) => $q->selectRaw('1')->from('payout_lease_payment')
                ->whereColumn('payout_lease_payment.lease_payment_id', 'lease_payments.id'));
        }

        return $query->orderBy('lease_payments.paid_at')->orderBy('lease_payments.id');
    }

    /**
     * Les types de ligne de bail qui reviennent au bailleur : ceux d'une location, et l'argent d'une vente CONCLUE (P362.02,
     * ADR-0174, point 6). Tant qu'elle ne l'est pas, il est détenu pour l'acheteur. Déjà versé, il reste au relevé de son mois,
     * même si la vente s'annule ensuite : la reprise est une autre ligne.
     *
     * @param  Builder<LeasePayment>  $query
     */
    public function whereReversable(Builder $query): void
    {
        $valeurs = fn (array $types): array => array_map(fn (LeasePaymentType $t): string => $t->value, $types);
        $query->whereIn('lease_payments.payment_type', $valeurs(self::LEASE_TYPES))
            ->orWhere(fn (Builder $vente) => $vente->whereIn('lease_payments.payment_type', $valeurs(self::SALE_TYPES))
                ->where(fn (Builder $q) => $q->whereIn('lease_payments.lease_id', Lease::withTrashed()->ventesConclues()->select('id'))
                    ->orWhereExists(fn ($verse) => $verse->selectRaw('1')->from('payout_lease_payment')
                        ->join('payouts', 'payouts.id', '=', 'payout_lease_payment.payout_id')
                        ->whereColumn('payout_lease_payment.lease_payment_id', 'lease_payments.id')
                        ->where('payouts.status', PayoutStatus::Completed->value)
                        ->where('payouts.payee_role', PayeeRole::Landlord->value)
                        // TCK-4104 — `OFFSET 0` garde la question par pièce : sans lui, PostgreSQL range d'abord TOUS les
                        // reversements versés de la plateforme, pour une poignée de dépôts à juger.
                        ->offset(0))));
    }

    /**
     * Le taux de commission du contrat ; `null` : celui de l'agence. Une vente porte la sienne, en montant : le taux s'en déduit,
     * et le taux de gestion de l'agence ne s'y applique jamais.
     */
    public static function tauxDuBail(?Lease $bail): ?float
    {
        if ($bail?->type !== LeaseType::Sale) {
            return $bail?->commission_rate !== null ? (float) $bail->commission_rate : null;
        }

        return $bail->commission_amount !== null && (float) $bail->sale_price > 0
            ? round((float) $bail->commission_amount * 100 / (float) $bail->sale_price, 8)
            : (float) ($bail->commission_rate ?? 0);
    }

    /**
     * P206.01 (ADR-0039, amendement du 2026-10-24, point 6 ; TCK-594 : « pénalités […] reviennent
     * au bailleur, entrent dans le brut et portent commission ») — les lignes de loyer dont la
     * pénalité de retard a été réglée dans la période (`late_fee_paid_at`), quel que soit le statut
     * du loyer, sauf `cancelled`. L'éligibilité est propre à la pénalité (`late_fee_payout_id`) :
     * une pénalité réglée après le reversement de son loyer reste reversable.
     *
     * @return Builder<LeasePayment>
     */
    public function lateFees(int $agencyId, int|array $landlordId, ?CarbonInterface $from = null, ?CarbonInterface $to = null, bool $onlyUnpaidOut = true, bool $recuesParLeBailleur = false): Builder
    {
        $query = LeasePayment::query()
            ->select('lease_payments.*')
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->where('leases.agency_id', $agencyId)
            ->where(fn (Builder $q) => $this->whereLandlord($q, 'leases.landlord_id', $landlordId))
            ->where(fn (Builder $q) => $this->whereLateFeeSettled($q, $recuesParLeBailleur));

        $this->horsPiecesGardees($query, 'leases', 'landlord_id', $agencyId, $landlordId, $onlyUnpaidOut);

        $this->period($query, 'lease_payments.late_fee_paid_at', $from, $to);

        if ($onlyUnpaidOut) {
            $query->whereNull('lease_payments.late_fee_payout_id');
        }

        return $query->with(self::BAIL)
            ->orderBy('lease_payments.late_fee_paid_at')
            ->orderBy('lease_payments.id');
    }

    /**
     * La pénalité réglée d'une ligne, en SQL : le prédicat de {@see self::lateFees()}, relu par la
     * création sous verrou. P349.04 — la ligne annulée qui garde une pénalité déjà versée ({@see EncaissementDejaVerse})
     * y reste : le relevé du mois versé ne change pas, sa reprise en est une autre ligne.
     *
     * @param  Builder<LeasePayment>  $query
     */
    public function whereLateFeeSettled(Builder $query, bool $recuesParLeBailleur = false): void
    {
        $query->where('lease_payments.late_fee_received_by_landlord', $recuesParLeBailleur)->where(fn (Builder $q) => $q->where('lease_payments.status', '!=', PaymentStatus::Cancelled->value)
            ->orWhere(fn (Builder $archive) => $archive->whereNotNull('lease_payments.late_fee_payout_id')
                ->whereNotNull('lease_payments.metadata->'.EncaissementDejaVerse::MARQUE)))
            ->whereIn('lease_payments.payment_type', array_map(fn ($t) => $t->value, self::LEASE_TYPES))
            ->whereNotNull('lease_payments.late_fee_paid_at')
            ->where('lease_payments.late_fee_amount', '>', 0);
    }

    /**
     * P206.01 (ADR-0039, amendement du 2026-10-24, point 6, « Encaisseur ») — une pénalité réglée
     * dans un checkout de la plateforme (la lecture de la clôture,
     * {@see PlatformPayoutService::lateFeeSettledByPlatform()}) attend que son `PlatformPayout` soit
     * `paid`, comme sa pièce (TCK-2064). Réglée à l'agence, elle est reversable aussitôt. Les agences
     * `individual` restent hors de la règle.
     *
     * @param  Collection<int, LeasePayment>  $lateFees
     * @return Collection<int, LeasePayment>
     */
    public function exceptLateFeesAwaitingPlatform(Collection $lateFees, Agency $agency): Collection
    {
        if ($agency->kind?->isIndividual() || $lateFees->isEmpty()) {
            return $lateFees;
        }

        $platform = app(PlatformPayoutService::class);
        $paid = PlatformPayout::query()
            ->whereIn('id', $lateFees->pluck('platform_payout_id')->concat($lateFees->pluck('late_fee_platform_payout_id'))->filter()->unique()->values())
            ->where('status', PlatformPayoutStatus::Paid->value)
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();

        // TCK-2793 (ADR-0039, amendement du 2026-11-14, point 4) — la pénalité payée SEULE et
        // encaissée par la plateforme attend SON reversement (`late_fee_platform_payout_id`), et non
        // celui du loyer de sa ligne.
        return $lateFees->reject(fn (LeasePayment $fee): bool => $platform->lateFeeAloneSettledByPlatform($fee)
            ? ! in_array((int) $fee->late_fee_platform_payout_id, $paid, true)
            : ! in_array((int) $fee->platform_payout_id, $paid, true) && $platform->lateFeeSettledByPlatform($fee))->values();
    }

    /**
     * P355.01, P355.04 — les factures réglées d'un bail qui reviennent au bailleur ({@see FacturesDuBailleur}). Éligibles
     * tant que `landlord_payout_id` est nul.
     *
     * @param  int|list<int>  $landlordId
     * @return Builder<Invoice>
     */
    public function leaseInvoices(int $agencyId, int|array $landlordId, ?CarbonInterface $from = null, ?CarbonInterface $to = null, bool $onlyUnpaidOut = true): Builder
    {
        $query = FacturesDuBailleur::reglees()
            ->where('leases.agency_id', $agencyId)
            ->where(fn (Builder $q) => $this->whereLandlord($q, 'leases.landlord_id', $landlordId))
            ->with('invoiceable');
        $this->horsPiecesGardees($query, 'leases', 'landlord_id', $agencyId, $landlordId, $onlyUnpaidOut);

        $this->period($query, 'invoices.paid_at', $from, $to);

        if ($onlyUnpaidOut) {
            $query->whereNull('invoices.landlord_payout_id');
        }

        return $query->orderBy('invoices.paid_at')->orderBy('invoices.id');
    }

    /**
     * L'attente de la plateforme (TCK-2064) pour ces factures : payées en ligne à la plateforme, elles attendent que son
     * reversement à l'agence soit payé (TCK-4098), hors agence `individual`.
     *
     * @param  Builder<Invoice>  $query
     * @return Builder<Invoice>
     */
    public function exceptInvoicesAwaitingPlatform(Builder $query, Agency $agency): Builder
    {
        return $agency->kind?->isIndividual() ? $query : $query->where(fn (Builder $q) => FacturesDuBailleur::horsPlateforme($q)
            ->orWhereExists(fn ($paid) => $paid->selectRaw('1')->from('platform_payouts')
                ->whereColumn('platform_payouts.id', 'invoices.platform_payout_id')
                ->where('platform_payouts.status', PlatformPayoutStatus::Paid->value)));
    }

    /**
     * TCK-2154 (P200.02, décision du porteur du 2026-10-24) — sans les pièces retenues pour
     * remboursement ({@see self::whereHeldForRefund()}).
     *
     * @return Builder<BookingPayment>
     */
    public function bookingPayments(int $agencyId, int|array $landlordId, ?CarbonInterface $from = null, ?CarbonInterface $to = null, bool $onlyUnpaidOut = true, bool $orPaidOut = false, bool $recuesParLeBailleur = false): Builder
    {
        // Reçue par le bailleur, une pièce n'est retenue par personne : l'agence ne la détient pas.
        if ($recuesParLeBailleur) {
            return $this->bookingPaymentsIncludingHeld($agencyId, $landlordId, $from, $to, $onlyUnpaidOut, $orPaidOut, true);
        }

        return $this->bookingPaymentsIncludingHeld($agencyId, $landlordId, $from, $to, $onlyUnpaidOut, $orPaidOut)
            ->whereNot(fn (Builder $q) => $this->whereHeldForRefund($q));
    }

    /**
     * TCK-2154 (P200.02) — les pièces de la période que la préparation retient, pour qu'elle les
     * signale (`held_for_refund`).
     *
     * @return Builder<BookingPayment>
     */
    public function bookingPaymentsHeldForRefund(int $agencyId, int $landlordId, ?CarbonInterface $from = null, ?CarbonInterface $to = null): Builder
    {
        return $this->bookingPaymentsIncludingHeld($agencyId, $landlordId, $from, $to)
            ->where(fn (Builder $q) => $this->whereHeldForRefund($q));
    }

    /**
     * TCK-2154 (P200.02) — parmi les acomptes cités, ceux qui sont retenus : la création d'un
     * reversement les refuse comme la préparation les écarte.
     *
     * @param  list<int>  $ids
     * @return list<int>
     */
    public function heldForRefundAmong(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return BookingPayment::query()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->whereIn('booking_payments.id', $ids)
            ->where(fn (Builder $q) => $this->whereHeldForRefund($q))
            ->pluck('booking_payments.id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /**
     * TCK-2154 (P200.02, décision du porteur du 2026-10-24) — une pièce est retenue quand sa
     * réservation est close (`cancelled`, `rejected`, `expired`) et que la tâche `booking_refund`
     * de cette réservation est ouverte, tant qu'aucun geste « remboursé » ne l'a touchée : un
     * remboursement partiel la libère (le reste gardé, `montant − refund_amount`, redevient
     * reversable), un total la passe `refunded`, la clôture de la tâche libère toutes ses pièces.
     * Une pièce déjà reversée n'est pas retenue : le relevé la garde.
     *
     * Exige la jointure `bookings`.
     *
     * @param  Builder<BookingPayment>  $query
     */
    private function whereHeldForRefund(Builder $query): void
    {
        $query->whereIn('bookings.status', [
            BookingStatus::Cancelled->value,
            BookingStatus::Rejected->value,
            BookingStatus::Expired->value,
        ])
            ->where(fn (Builder $r) => $r->whereNull('booking_payments.refund_amount')->orWhere('booking_payments.refund_amount', 0))
            ->whereExists(fn ($task) => $task->selectRaw('1')->from('tasks')
                ->where('tasks.taskable_type', (new Booking)->getMorphClass())
                ->whereColumn('tasks.taskable_id', 'bookings.id')
                ->where('tasks.metadata->kind', BookingRefundTaskService::KIND)
                ->whereNotIn('tasks.status', [TaskStatus::Done->value, TaskStatus::Cancelled->value])
                ->whereNull('tasks.deleted_at'))
            ->whereNotExists(fn ($out) => $out->selectRaw('1')->from('payout_booking_payment')
                ->whereColumn('payout_booking_payment.booking_payment_id', 'booking_payments.id'));
    }

    /** @return Builder<BookingPayment> */
    private function bookingPaymentsIncludingHeld(int $agencyId, int|array $landlordId, ?CarbonInterface $from = null, ?CarbonInterface $to = null, bool $onlyUnpaidOut = true, bool $orPaidOut = false, bool $recuesParLeBailleur = false): Builder
    {
        $query = BookingPayment::query()
            ->select('booking_payments.*')
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->join('properties', 'properties.id', '=', 'bookings.property_id')
            ->where('bookings.agency_id', $agencyId)
            ->where(fn (Builder $q) => $this->whereLandlord($q, 'properties.user_id', $landlordId))
            ->where(fn (Builder $q) => $this->paidOrPaidOut($q, 'booking_payments', 'payout_booking_payment', 'booking_payment_id', $orPaidOut))
            ->whereIn('booking_payments.payment_type', array_map(fn ($t) => $t->value, self::BOOKING_TYPES))
            ->whereNotNull('booking_payments.paid_at')
            ->where('booking_payments.received_by_landlord', $recuesParLeBailleur)
            ->with('booking:id,reference_number,property_id,agency_id');

        $this->horsPiecesGardees($query, 'properties', 'user_id', $agencyId, $landlordId, $onlyUnpaidOut);

        $this->period($query, 'booking_payments.paid_at', $from, $to);

        if ($onlyUnpaidOut) {
            $query->whereNotExists(fn ($q) => $q->selectRaw('1')->from('payout_booking_payment')
                ->whereColumn('payout_booking_payment.booking_payment_id', 'booking_payments.id'));
        }

        return $query->orderBy('booking_payments.paid_at')->orderBy('booking_payments.id');
    }

    /**
     * TCK-2640 — un bailleur, ou plusieurs : la liste des bailleurs d'une agence lit les chiffres
     * de leurs relevés en une passe ({@see OwnerStatementService::totalsFor()}), sur ces mêmes
     * requêtes. Un entier se lit exactement comme avant.
     *
     * @param  int|list<int>  $landlordId
     */
    private function whereLandlord(Builder $query, string $column, int|array $landlordId): void
    {
        is_array($landlordId) ? $query->whereIn($column, $landlordId) : $query->where($column, $landlordId);
    }

    /**
     * TCK-3982 (P342.01) — les pièces d'un bien gardé par l'agence ({@see PiecesGardees}). `$reversable` : la lecture des
     * pièces à reverser, où elles suivent la règle du personnel ; sinon le relevé, où un bailleur ne les lit pas.
     *
     * @param  int|list<int>  $landlordId
     */
    private function horsPiecesGardees(Builder $query, string $table, string $titulaire, int $agencyId, int|array $landlordId, bool $reversable): void
    {
        if (! $reversable) {
            PiecesGardees::horsDuReleve($query, $table, $titulaire);

            return;
        }

        $exclus = PiecesGardees::sansPersonnel($agencyId, $landlordId);
        if ($exclus !== []) {
            $query->whereNot(fn (Builder $q) => $q->where("{$table}.held_by_agency", true)->whereIn("{$table}.{$titulaire}", $exclus));
        }
    }

    /**
     * TCK-2151 (P177.01, ADR-0039, amendement du 2026-10-24, point 1) — `$orPaidOut`, lu par le seul
     * relevé de gérance : une pièce portée par un reversement au bailleur `completed`, avec sa copie
     * (TCK-2017), se lit quel que soit son statut du jour. Le remboursement postérieur figure par sa
     * reprise, au mois du remboursement. Une ligne de pivot sans copie se lit comme avant.
     *
     * @param  Builder<LeasePayment>|Builder<BookingPayment>  $query
     */
    private function paidOrPaidOut(Builder $query, string $table, string $pivot, string $column, bool $orPaidOut): void
    {
        $query->where("{$table}.status", PaymentStatus::Paid->value);
        if ($orPaidOut) {
            $query->orWhereExists(fn ($q) => $q->selectRaw('1')->from($pivot)
                ->join('payouts', 'payouts.id', '=', "{$pivot}.payout_id")
                ->whereColumn("{$pivot}.{$column}", "{$table}.id")
                ->whereNotNull("{$pivot}.amount")
                ->where('payouts.status', PayoutStatus::Completed->value)
                ->where('payouts.payee_role', PayeeRole::Landlord->value)
                // TCK-4104 — comme {@see self::whereReversable()} : seules les pièces non soldées posent la question.
                ->offset(0));
        }
    }

    /**
     * TCK-2064 (P178.01, décision du porteur du 2026-10-23, option stricte) — retire des pièces
     * éligibles celles que la plateforme a encaissées (soldées par une intégration globale, la
     * lecture de `PlatformPayoutService::isSettledByPlatform()`) tant que leur `PlatformPayout`
     * n'est pas `paid` : l'agence n'a pas encore reçu cet argent, elle ne le reverse pas au bailleur.
     * Les agences `individual` restent hors de la règle (ADR-0039 § 2).
     *
     * Lu par la préparation et la création seules : le relevé de gérance et l'effacement de compte
     * comptent toujours ces pièces comme dues au bailleur.
     *
     * @template TModel of LeasePayment|BookingPayment
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    public function exceptAwaitingPlatform(Builder $query, Agency $agency): Builder
    {
        if ($agency->kind?->isIndividual()) {
            return $query;
        }

        $table = $query->getModel()->getTable();

        return $query->where(fn (Builder $q) => $q->whereNotSettledByPlatform()
            ->orWhereExists(fn ($paid) => $paid->selectRaw('1')->from('platform_payouts')
                ->whereColumn('platform_payouts.id', "{$table}.platform_payout_id")
                ->where('platform_payouts.status', PlatformPayoutStatus::Paid->value)));
    }

    /**
     * Les factures d'intervention refacturables au bailleur du bien, validées et non imputées, dont
     * l'intervention est `completed` ou `closed`.
     *
     * @return Builder<ServiceProviderBill>
     */
    public function rechargeableBills(int $agencyId, int $landlordId): Builder
    {
        $query = ServiceProviderBill::query()
            ->select('service_provider_bills.*')
            ->join('properties', 'properties.id', '=', 'service_provider_bills.property_id')
            ->where('service_provider_bills.agency_id', $agencyId)
            ->where('properties.user_id', $landlordId)
            // TCK-2911 (ADR-0120 § 4) — refacturable, validée ou payée : la règle du bilan du bailleur.
            ->chargedToLandlord()
            ->whereNull('service_provider_bills.imputed_payout_id')
            // TCK-2270 (P224.01) — pour un travail rendu : ni contestée, ni reprise, ni annulée.
            ->whereRequestBillable()
            ->orderBy('service_provider_bills.id');
        $this->horsPiecesGardees($query, 'properties', 'user_id', $agencyId, $landlordId, true);

        return $query;
    }

    /**
     * `$retainedRates` (P177.02, TCK-2017) : le taux qu'un reversement a déjà appliqué à une pièce,
     * par id. Il l'emporte sur le taux du jour : c'est le relevé de gérance qui le passe.
     *
     * @param  Collection<int, LeasePayment>  $leasePayments
     * @param  Collection<int, BookingPayment>  $bookingPayments
     * @param  Collection<int, ServiceProviderBill>  $bills
     * @param  array{lease_payments?: array<int, float>, booking_payments?: array<int, float>, late_fees?: array<int, float>}  $retainedRates
     * @param  Collection<int, LeasePayment>|null  $lateFees  les lignes de {@see self::lateFees()} (P206.01)
     * @param  array{lease_payments?: array<int, float>, booking_payments?: array<int, float>}  $retainedAmounts  TCK-2151 (P177.01) : le montant qu'un reversement versé a pris de la pièce (copie du pivot), qui l'emporte sur `montant − refund_amount` du jour
     * @param  Collection<int, Invoice>|null  $invoices  les factures de {@see self::leaseInvoices()} (P355.01, P355.04)
     * @return array{
     *     currency: string,
     *     lines: array{lease_payments: list<array<string,mixed>>, booking_payments: list<array<string,mixed>>, service_provider_bills: list<array<string,mixed>>, late_fees: list<array<string,mixed>>, lease_invoices: list<array<string,mixed>>},
     *     totals: array{gross: float, commission: float, fees: float, net: float},
     * }
     */
    public function compute(Agency $agency, Collection $leasePayments, Collection $bookingPayments, Collection $bills, array $retainedRates = [], ?Collection $lateFees = null, array $retainedAmounts = [], ?Collection $invoices = null): array
    {
        $lateFees ??= collect();
        $invoices ??= collect();
        $currency = $this->currencyOf($agency, $leasePayments, $bookingPayments, $bills, $lateFees, $invoices);

        return $this->computeIn($currency, $agency, $leasePayments, $bookingPayments, $bills, $retainedRates, $lateFees, $retainedAmounts, $invoices);
    }

    /**
     * P268.01 (ADR-0039, amendement du 2026-12-23) — la LECTURE du même calcul : une computation par devise,
     * celle de l'agence d'abord et toujours là, sans conversion ni somme commune. Le refus
     * `payout.mixed_currencies` de {@see self::compute()} ne vaut que pour l'écriture d'un reversement.
     *
     * @param  Collection<int, LeasePayment>  $leasePayments
     * @param  Collection<int, BookingPayment>  $bookingPayments
     * @param  Collection<int, ServiceProviderBill>  $bills
     * @param  array<string, array<int, float>>  $retainedRates
     * @param  Collection<int, LeasePayment>|null  $lateFees
     * @param  array<string, array<int, float>>  $retainedAmounts
     * @param  Collection<int, Invoice>|null  $invoices  les factures de {@see self::leaseInvoices()}
     * @return array<string, array<string, mixed>> par code de devise
     */
    public function computeByCurrency(Agency $agency, Collection $leasePayments, Collection $bookingPayments, Collection $bills, array $retainedRates = [], ?Collection $lateFees = null, array $retainedAmounts = [], ?Collection $invoices = null, bool $avecLignes = true): array
    {
        $own = self::agencyCurrency($agency)->value;
        $sets = array_map(
            fn (Collection $set): Collection => $set->groupBy(fn (object $item): string => self::currencyCodeOf(self::brut($item)['currency'] ?? null, $agency)),
            [$leasePayments, $bookingPayments, $bills, $lateFees ?? collect(), $invoices ?? collect()],
        );
        $others = collect($sets)->flatMap(fn (Collection $set) => $set->keys())->unique()->reject(fn (string $code) => $code === $own)->sort();

        $byCurrency = [];
        foreach ([$own, ...$others] as $code) {
            [$leases, $bookings, $billed, $fees, $billedToTenant] = array_map(fn (Collection $set): Collection => $set->get($code, collect()), $sets);
            $byCurrency[$code] = $this->computeIn(Currency::from($code), $agency, $leases, $bookings, $billed, $retainedRates, $fees, $retainedAmounts, $billedToTenant, $avecLignes);
        }

        return $byCurrency;
    }

    public static function agencyCurrency(Agency $agency): Currency
    {
        return $agency->currency instanceof Currency ? $agency->currency : Currency::default();
    }

    /** Le code de la devise d'une pièce, castée ou non ; absente ou inconnue, elle vaut celle de l'agence. */
    public static function currencyCodeOf(Currency|string|null $currency, Agency $agency): string
    {
        $case = $currency instanceof Currency ? $currency : Currency::tryFrom((string) $currency);

        return ($case ?? self::agencyCurrency($agency))->value;
    }

    /**
     * Le calcul lui-même, sur des pièces qui sont toutes dans `$currency`.
     *
     * @param  Collection<int, LeasePayment>  $leasePayments
     * @param  Collection<int, BookingPayment>  $bookingPayments
     * @param  Collection<int, ServiceProviderBill>  $bills
     * @param  array<string, array<int, float>>  $retainedRates
     * @param  Collection<int, LeasePayment>  $lateFees
     * @param  array<string, array<int, float>>  $retainedAmounts
     * @param  Collection<int, Invoice>|null  $invoices  les factures de {@see self::leaseInvoices()}
     * @return array<string, mixed>
     */
    private function computeIn(Currency $currency, Agency $agency, Collection $leasePayments, Collection $bookingPayments, Collection $bills, array $retainedRates, Collection $lateFees, array $retainedAmounts, Collection $invoices, bool $avecLignes = true): array
    {
        // TCK-4104 — le taux d'un bail se lit une fois, pas deux par pièce.
        $taux = [];
        $tauxDuBail = function (?Lease $bail) use (&$taux): ?float {
            $cle = $bail === null ? 0 : spl_object_id($bail);

            return array_key_exists($cle, $taux) ? $taux[$cle] : $taux[$cle] = self::tauxDuBail($bail);
        };
        $places = $currency->decimalPlaces();
        // P283.02 — le taux du jour ne sert qu'aux pièces encaissées avant que le leur ne soit figé.
        $agencyRate = $agency->commission_rate !== null ? (float) $agency->commission_rate : 0.0;

        $leaseLines = [];
        foreach ($leasePayments as $payment) {
            $rate = $retainedRates['lease_payments'][$payment->id]
                ?? ($tauxDuBail($payment->lease) ?? (float) ($payment->agency_commission_rate_at_payment ?? $agencyRate));
            $amount = $retainedAmounts['lease_payments'][$payment->id] ?? $this->kept($payment);
            if (! $avecLignes) {
                $leaseLines[] = ['amount' => $amount, 'commission' => $this->round($amount * $rate / 100, $places)];

                continue;
            }
            $leaseLines[] = [
                'id' => $payment->id,
                'reference_number' => $payment->reference_number,
                'payment_type' => $payment->payment_type?->value,
                'lease_id' => $payment->lease_id,
                'lease_reference' => $payment->lease?->reference_number,
                'property_id' => $payment->lease?->property_id,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'amount' => $amount,
                'commission_rate' => $rate,
                'commission_rate_source' => $tauxDuBail($payment->lease) !== null ? 'lease' : 'agency',
                'commission' => $this->round($amount * $rate / 100, $places),
            ];
        }

        $bookingLines = [];
        foreach ($bookingPayments as $payment) {
            $amount = $retainedAmounts['booking_payments'][$payment->id] ?? $this->kept($payment);
            $rate = $retainedRates['booking_payments'][$payment->id] ?? (float) ($payment->agency_commission_rate_at_payment ?? $agencyRate);
            if (! $avecLignes) {
                $bookingLines[] = ['amount' => $amount, 'commission' => $this->round($amount * $rate / 100, $places)];

                continue;
            }
            $bookingLines[] = [
                'id' => $payment->id,
                'reference_number' => $payment->reference_number,
                'payment_type' => $payment->payment_type?->value,
                'booking_id' => $payment->booking_id,
                'booking_reference' => $payment->booking?->reference_number,
                'property_id' => $payment->booking?->property_id,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'amount' => $amount,
                'commission_rate' => $rate,
                'commission_rate_source' => 'agency',
                'commission' => $this->round($amount * $rate / 100, $places),
            ];
        }

        // P206.01 — la pénalité réglée : une ligne à part, datée de son règlement, au taux du bail.
        $lateFeeLines = [];
        foreach ($lateFees as $payment) {
            $rate = $retainedRates['late_fees'][$payment->id]
                ?? ($tauxDuBail($payment->lease) ?? (float) ($payment->late_fee_commission_rate_at_payment ?? $agencyRate));
            // P206.04 — net de la part rendue par un remboursement (ADR-0039, amendement du 2026-10-24, point 7).
            $amount = max(0.0, (float) $payment->late_fee_amount - (float) ($payment->late_fee_refund_amount ?? 0));
            if (! $avecLignes) {
                $lateFeeLines[] = ['amount' => $amount, 'commission' => $this->round($amount * $rate / 100, $places)];

                continue;
            }
            $lateFeeLines[] = [
                'id' => $payment->id,
                'reference_number' => $payment->reference_number,
                'payment_type' => 'late_fee',
                'lease_id' => $payment->lease_id,
                'lease_reference' => $payment->lease?->reference_number,
                'property_id' => $payment->lease?->property_id,
                'paid_at' => $payment->late_fee_paid_at?->toIso8601String(),
                'amount' => $amount,
                'commission_rate' => $rate,
                'commission_rate_source' => $tauxDuBail($payment->lease) !== null ? 'lease' : 'agency',
                'commission' => $this->round($amount * $rate / 100, $places),
            ];
        }

        // P355.01, P355.04 — la part retenue sur la caution n'est pas un revenu de gestion : elle ne porte pas commission.
        $invoiceLines = [];
        foreach ($invoices as $invoice) {
            /** @var Lease|null $lease */
            $lease = $invoice->invoiceable;
            $rate = $invoice->landlord_share === FacturesDuBailleur::RETENUE ? 0.0
                : $retainedRates['lease_invoices'][$invoice->id]
                    ?? (self::tauxDuBail($lease) ?? (float) ($invoice->agency_commission_rate_at_payment ?? $agencyRate));
            $amount = $retainedAmounts['lease_invoices'][$invoice->id] ?? FacturesDuBailleur::gardee($invoice);
            $invoiceLines[] = [
                'id' => $invoice->id,
                'reference_number' => $invoice->reference_number,
                'payment_type' => $invoice->landlord_share,
                'lease_id' => $invoice->invoiceable_id,
                'lease_reference' => $lease?->reference_number,
                'property_id' => $lease?->property_id,
                'paid_at' => $invoice->paid_at?->toIso8601String(),
                'amount' => $amount,
                'commission_rate' => $rate,
                'commission_rate_source' => self::tauxDuBail($lease) !== null || $invoice->landlord_share === FacturesDuBailleur::RETENUE ? 'lease' : 'agency',
                'commission' => $this->round($amount * $rate / 100, $places),
            ];
        }

        $billLines = [];
        foreach ($bills as $bill) {
            $billLines[] = [
                'id' => $bill->id,
                'reference_number' => $bill->reference_number,
                'maintenance_request_id' => $bill->maintenance_request_id,
                'property_id' => $bill->property_id,
                'amount' => $this->round((float) $bill->amount, $places),
            ];
        }

        $gross = $this->round(array_sum(array_column($leaseLines, 'amount')) + array_sum(array_column($bookingLines, 'amount')) + array_sum(array_column($lateFeeLines, 'amount')) + array_sum(array_column($invoiceLines, 'amount')), $places);
        $commission = $this->round(array_sum(array_column($leaseLines, 'commission')) + array_sum(array_column($bookingLines, 'commission')) + array_sum(array_column($lateFeeLines, 'commission')) + array_sum(array_column($invoiceLines, 'commission')), $places);
        $fees = $this->round(array_sum(array_column($billLines, 'amount')), $places);

        return [
            'currency' => $currency->value,
            'lines' => [
                'lease_payments' => $leaseLines,
                'booking_payments' => $bookingLines,
                'service_provider_bills' => $billLines,
                'late_fees' => $lateFeeLines,
                'lease_invoices' => $invoiceLines,
            ],
            'totals' => [
                'gross' => $gross,
                'commission' => $commission,
                'fees' => $fees,
                'net' => $this->round($gross - $commission - $fees, $places),
            ],
        ];
    }

    /**
     * TCK-1214 (P76.02, option (b) du porteur) — un remboursement partiel laisse la pièce `paid` :
     * le bailleur reçoit ce qui a été gardé, `montant − refund_amount`, et la commission se calcule
     * sur cette base.
     */
    private function kept(object $payment): float
    {
        // TCK-4104 — les valeurs brutes de la ligne : le cast `decimal` coûtait plus que tout le calcul sur un an de loyers.
        $brut = self::brut($payment);

        return max(0.0, (float) ($brut['amount'] ?? 0) - (float) ($brut['refund_amount'] ?? 0));
    }

    /**
     * TCK-4104 — les colonnes d'une pièce sans leurs casts ; une pièce nue (`OwnerStatementService::pieces()`) l'est déjà.
     *
     * @return array<string, mixed>
     */
    private static function brut(object $piece): array
    {
        return $piece instanceof Model ? $piece->getAttributes() : (array) $piece;
    }

    /**
     * Toutes les pièces sont dans la devise de l'agence : un reversement ne mélange pas deux
     * devises (V1 ne convertit pas, `Currency`).
     */
    private function currencyOf(Agency $agency, Collection ...$sets): Currency
    {
        $agencyCurrency = self::agencyCurrency($agency);

        foreach ($sets as $set) {
            foreach ($set as $item) {
                if (self::currencyCodeOf($item->currency, $agency) !== $agencyCurrency->value) {
                    abort_code(422, 'payout.mixed_currencies');
                }
            }
        }

        return $agencyCurrency;
    }

    /**
     * La règle de `PaymentGatewayService::roundToCurrencyUnit()` (TCK-593, l'arrondi XOF de
     * référence) : à l'unité de la devise, au plus proche, la moitié vers le haut. Ce qui entre
     * et ce qui sort s'arrondissent de la même façon.
     */
    private function round(float $value, int $places): float
    {
        return round($value, $places, PHP_ROUND_HALF_UP);
    }

    private function period(Builder $query, string $column, ?CarbonInterface $from, ?CarbonInterface $to): void
    {
        if ($from !== null) {
            $query->where($column, '>=', $from->copy()->startOfDay());
        }
        if ($to !== null) {
            $query->where($column, '<=', $to->copy()->endOfDay());
        }
    }
}
