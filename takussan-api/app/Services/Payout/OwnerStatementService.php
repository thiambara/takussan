<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\PayoutMethod;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\ServiceProviderBill;
use App\Models\User;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Media\PublicPhotoUrl;
use App\Services\Media\WatermarkRequirement;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payments\LeasePaymentReminderReader;
use App\Services\Payments\RentMonthStatus;
use App\Services\Reporting\OverdueInstalment;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-594 (ADR-0039 §3) — le relevé de gérance d'un bailleur, dans une agence, pour un mois
 * (`YYYY-MM`) ou une année (`YYYY`, l'attestation annuelle).
 *
 * Il se lit sur les MÊMES règles que la préparation ({@see PayoutCalculator}) : encaissements
 * éligibles de la période (`paid_at`), commission ligne par ligne ; les frais sont les factures
 * d'intervention imputées aux reversements versés dans la période (`processed_at`, P177.03), et le
 * versé se lit sur ces mêmes reversements. La liste cite aussi les reversements qui portent un
 * encaissement de la période, marqués `paid_in_period` quand ils ont été versés dans la période.
 * Il ne lit que `payee_role = landlord` : la caution rendue
 * au locataire n'est pas un reversement au bailleur.
 *
 * P268.01 (ADR-0039, amendement du 2026-12-23) — chaque montant est celui de la devise de l'agence ; les
 * autres devises suivent dans `other_currencies`, sans conversion ({@see AmountsByCurrency}), et une ligne
 * d'une autre devise que celle de l'agence porte `currency`.
 */
final class OwnerStatementService
{
    /** TCK-2649 — un bail qui a occupé le bien : ni brouillon, ni en attente de signature. */
    private const OCCUPYING_STATUSES = [
        LeaseStatus::Active->value, LeaseStatus::Terminating->value, LeaseStatus::Expired->value,
        LeaseStatus::Terminated->value, LeaseStatus::Renewed->value,
    ];

    /**
     * TCK-2760 (ADR-0100, amendement du 2026-11-12) — le premier jour de la fenêtre du solde
     * cumulé ({@see self::balances()}) : antérieur à toute donnée, la plateforme n'a rien encaissé
     * avant.
     */
    public const BALANCE_ORIGIN = '2000-01-01';

    private const PROPERTY_AMOUNTS = ['collected', 'commission', 'fees', 'net'];

    /** P268.01 — les totaux d'une devise, dans l'ordre où ils sont rendus. */
    private const TOTALS = ['gross', 'commission', 'fees', 'net', 'clawback', 'credit', 'paid_out', 'remaining_to_pay'];

    public function __construct(
        private readonly PayoutCalculator $calculator,
        private readonly PayoutClawbacks $clawbacks,
        private readonly PayoutCredits $credits,
        private readonly EncaissementDuBailleur $duBailleur,
    ) {}

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable, 2: bool} début, fin, annuel */
    public static function period(string $period): array
    {
        if (preg_match('/^\d{4}$/', $period) === 1) {
            $start = CarbonImmutable::create((int) $period, 1, 1)->startOfDay();

            return [$start, $start->endOfYear(), true];
        }

        $start = CarbonImmutable::createFromFormat('!Y-m', $period)->startOfMonth();

        return [$start, $start->endOfMonth(), false];
    }

    /**
     * TCK-2760 — `balance` (le solde cumulé au jour, {@see self::balance()}) ne dépend pas de la
     * période. `$withBalance` faux l'omet : l'instantané envoyé ne le garde pas
     * ({@see OwnerStatementSnapshots::record()}), et n'a donc pas à le calculer.
     *
     * @return array<string, mixed>
     */
    public function statement(Agency $agency, User $landlord, string $period, bool $withBalance = true): array
    {
        [$start, $end, $annual] = self::period($period);

        [
            'computation' => $computation,
            'carrying' => $carrying,
            'paid' => $paid,
            'totals' => $totals,
            'others' => $others,
        ] = $this->figures($agency, [(int) $landlord->id], $start, $end)[(int) $landlord->id];
        $paidIds = $paid->pluck('id')->all();
        $payouts = $carrying->concat($paid)->unique('id')->sortBy('id')->values();

        return [
            'agency' => ['id' => $agency->id, 'name' => $agency->name],
            // P234.06 (TCK-2315) — la raison sociale d'un bailleur société, `null` pour un particulier.
            'landlord' => [
                'id' => $landlord->id,
                // P235.02 (TCK-2369) — nom, puis `username`, puis « — » : jamais `''` ni `null` pour un compte sans nom.
                'name' => $landlord->nameWithoutContact(),
                'company_name' => OwnerProfile::companyNameOf((int) $landlord->id, (int) $agency->id),
            ],
            'period' => $period,
            'annual' => $annual,
            'period_start' => $start->toDateString(),
            'period_end' => $end->toDateString(),
            'currency' => $computation['currency'],
            'totals' => $totals,
            ...$others,
            // TCK-2760 — le solde cumulé au jour, à côté des totaux de la période.
        ] + ($withBalance ? ['balance' => $this->balance($agency, $landlord)] : []) + [
            'next_payout' => $this->nextPayout($agency, $landlord),
            // TCK-2915 — la règle de versement : le jour du mandat, sinon celui de l'agence.
            'payout_rule' => PayoutDay::of((int) $landlord->id, (int) $agency->id),
            'properties' => $this->properties($agency, $landlord, $start, $end, $this->amountsByProperty($agency, $computation['lines'])),
            // P351.01 (ADR-0159, point 2) — « reçu par vous » : hors du brut et du reste à verser.
            'lines' => $computation['lines'] + ['received_by_landlord' => $this->duBailleur->lignes($agency, (int) $landlord->id, $start, $end)],
            'payouts' => $payouts->map(fn (Payout $p): array => self::payoutRow($p, in_array($p->id, $paidIds, true)))->values()->all(),
            // TCK-2915 — le compteur de l'onglet « Versements » : la longueur de `payouts[]`.
            'payouts_count' => $payouts->count(),
            'unpaid' => $this->unpaid($agency, $landlord, $start, $end),
            'late_fees_outstanding' => $this->lateFeesOutstanding($agency, $landlord, $start, $end),
        ];
    }

    /**
     * TCK-2640 — les totaux du relevé de plusieurs bailleurs d'une agence pour une période, en un
     * nombre de requêtes qui ne dépend pas du nombre de bailleurs : la liste des bailleurs les lit
     * pour sa page entière. Ce sont les totaux de {@see self::statement()}, calculés par le MÊME
     * chemin ({@see self::figures()}) — jamais une seconde règle. Un bailleur sans rien rend des
     * totaux à zéro.
     *
     * @param  list<int>  $landlordIds
     * @return array<int, array<string, mixed>> par bailleur ; `other_currencies` à côté des totaux (P268.01)
     */
    public function totalsFor(Agency $agency, array $landlordIds, string $period): array
    {
        [$start, $end] = self::period($period);

        return array_map(fn (array $f): array => [...$f['totals'], ...$f['others']], $this->figures($agency, $landlordIds, $start, $end, avecLignes: false));
    }

    /**
     * TCK-2760 (ADR-0100, amendement du 2026-11-12, décision 4 (a) du porteur) — le reste à verser
     * au bailleur est un SOLDE CUMULÉ arrêté au jour : ce que l'agence lui doit aujourd'hui, qu'elle
     * verse dans le mois ou le mois suivant. C'est {@see self::remainingToPay()} appliqué aux totaux
     * de {@see self::figures()} sur la fenêtre [{@see self::BALANCE_ORIGIN}, aujourd'hui à Dakar] —
     * le même calcul que le reste d'une période, jamais une seconde formule : la somme des restes
     * mensuels rejoint donc le solde. Il ne dépend d'aucune période, se lit dans l'agence du relevé,
     * et garde son signe (négatif s'il a été trop versé). Une reprise s'annule dans `net − paid_out`
     * (le versé la compte avant reprise) : imputée ou non, elle ne change pas le solde.
     *
     * Plusieurs bailleurs en un nombre de requêtes qui ne dépend pas de leur nombre, comme
     * {@see self::totalsFor()} : le carnet le lit pour son périmètre entier.
     *
     * @param  list<int>  $landlordIds
     * @return array<int, array{remaining_to_pay: float, as_of: string, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}> par bailleur
     */
    public function balances(Agency $agency, array $landlordIds): array
    {
        $today = now(OverdueInstalment::TIMEZONE)->toDateString();
        $start = CarbonImmutable::parse(self::BALANCE_ORIGIN)->startOfDay();
        $end = CarbonImmutable::parse($today)->endOfDay();

        return array_map(fn (array $f): array => [
            'remaining_to_pay' => (float) $f['totals']['remaining_to_pay'],
            'as_of' => $today,
            ...AmountsByCurrency::only($f['others'], ['remaining_to_pay']),
        ], $this->figures($agency, $landlordIds, $start, $end, avecLignes: false));
    }

    /**
     * TCK-2760 — le solde cumulé au jour d'un bailleur ({@see self::balances()}).
     *
     * @return array{remaining_to_pay: float, as_of: string, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}
     */
    public function balance(Agency $agency, User $landlord): array
    {
        return $this->balances($agency, [(int) $landlord->id])[(int) $landlord->id];
    }

    /**
     * P268.01 — reste-t-il à verser à ce bailleur, dans l'une ou l'autre devise ? Un solde n'est nul que si
     * chaque devise l'est ; un trop-versé dans l'une ne couvre pas ce qui reste dans l'autre.
     *
     * @param  array{remaining_to_pay: float, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}|null  $balance
     */
    public static function owes(?array $balance): bool
    {
        return $balance !== null && ($balance['remaining_to_pay'] > 0
            || collect($balance['other_currencies'] ?? [])->contains(fn (array $other): bool => $other['remaining_to_pay'] > 0));
    }

    /** TCK-4104 — ce que les totaux lisent d'un loyer encaissé ou d'une pénalité, et rien d'autre. */
    private const COLONNES_DES_TOTAUX = [
        'lease_payments.id', 'lease_payments.lease_id', 'lease_payments.currency', 'lease_payments.amount',
        'lease_payments.refund_amount', 'lease_payments.agency_commission_rate_at_payment',
        'lease_payments.late_fee_amount', 'lease_payments.late_fee_refund_amount', 'lease_payments.late_fee_payout_id',
        'lease_payments.late_fee_payout_commission_rate', 'lease_payments.late_fee_commission_rate_at_payment',
    ];

    /**
     * Les pièces de loyer du relevé. TCK-4104 — pour les seuls totaux, des lignes NUES (colonnes utiles, bail attaché) : le
     * carnet lit tous les loyers de l'agence depuis l'origine, et un modèle Eloquent par loyer coûtait dix fois la requête.
     * Le calcul qui les lit est le même ({@see PayoutCalculator::computeByCurrency()}).
     *
     * @param  Builder<LeasePayment>  $query
     * @return Collection<int, LeasePayment|object>
     */
    private function pieces(Builder $query, bool $avecLignes): Collection
    {
        if ($avecLignes) {
            return $query->get();
        }

        $pieces = $query->select(self::COLONNES_DES_TOTAUX)->toBase()->get();
        // Comme la relation `lease` : un bail supprimé ne s'y charge pas.
        $baux = Lease::query()->whereIntegerInRaw('id', $pieces->pluck('lease_id')->unique()->values()->all())
            ->get(explode(',', substr(PayoutCalculator::BAIL, strlen('lease:'))))->keyBy('id');

        return $pieces->each(fn (object $piece) => $piece->lease = $baux->get($piece->lease_id));
    }

    /**
     * Le cœur du relevé, pour un bailleur ou plusieurs : les pièces de la période, les reversements
     * qui les portent et ceux versés dans la période, les frais, la reprise, puis le calcul de
     * {@see PayoutCalculator::computeByCurrency()} bailleur par bailleur — chacun sur SES pièces et SES
     * reversements, exactement comme s'il était seul.
     *
     * @param  list<int>  $landlordIds
     * @param  bool  $avecLignes  TCK-4104 — `false` : les seuls totaux, sans les lignes du relevé ni leurs dates (le carnet lit
     *                            tous les loyers de l'agence depuis l'origine, pour des soldes)
     * @return array<int, array{computation: array<string, mixed>, carrying: Collection<int, Payout>, paid: Collection<int, Payout>, totals: array<string, float>, others: array{other_currencies?: list<array<string, string|float>>}}>
     */
    private function figures(Agency $agency, array $landlordIds, CarbonImmutable $start, CarbonImmutable $end, bool $avecLignes = true): array
    {
        $ids = array_values(array_unique(array_map('intval', $landlordIds)));
        if ($ids === []) {
            return [];
        }
        $agencyId = (int) $agency->id;

        // TCK-2151 (P177.01) — une pièce d'un reversement versé se lit par sa copie, quel que soit son
        // statut du jour : le mois versé ne change plus quand elle est remboursée ensuite.
        $leasePayments = $this->pieces($this->calculator->leasePayments($agencyId, $ids, $start, $end, false, true), $avecLignes);
        $bookingPayments = $this->calculator->bookingPayments($agencyId, $ids, $start, $end, false, true)->get();
        // Le bailleur d'un acompte est le titulaire du bien de sa réservation (la jointure du calcul).
        $bookingLandlords = Property::withTrashed()
            ->whereIn('id', $bookingPayments->map(fn (BookingPayment $p) => $p->booking?->property_id)->filter()->unique()->values())
            ->pluck('user_id', 'id');
        $bookingPayments = $bookingPayments->groupBy(fn (BookingPayment $p) => (int) ($bookingLandlords[$p->booking?->property_id] ?? 0));

        // P206.01 — la pénalité réglée dans la période, reversée ou non, comme les pièces.
        $lateFees = $this->pieces($this->calculator->lateFees($agencyId, $ids, $start, $end, false), $avecLignes);
        // P355.01, P355.04 — l'indemnité de départ et la part retenue sur la caution, réglées dans la période.
        $invoices = $this->calculator->leaseInvoices($agencyId, $ids, $start, $end, false)->get();
        // Le bailleur d'une pièce de loyer est celui de son bail — lu avec les baux supprimés, que la
        // jointure du calcul garde aussi (leur pièce n'a plus de relation `lease` chargée).
        $leaseLandlords = Lease::withTrashed()
            ->whereIn('id', $leasePayments->concat($lateFees)->pluck('lease_id')->concat($invoices->pluck('invoiceable_id'))->unique()->values())
            ->pluck('landlord_id', 'id');
        $leasePayments = $leasePayments->groupBy(fn (object $p) => (int) ($leaseLandlords[$p->lease_id] ?? 0));
        $lateFees = $lateFees->groupBy(fn (object $p) => (int) ($leaseLandlords[$p->lease_id] ?? 0));

        $invoices = $invoices->groupBy(fn (Invoice $i) => (int) ($leaseLandlords[$i->invoiceable_id] ?? 0));

        [$carrying, $pivots] = $this->payoutsCarrying($agencyId, $ids, $leasePayments, $bookingPayments, $lateFees, $invoices, $avecLignes);
        // P177.03 (TCK-2041) — le versé et les frais vont au mois de `processed_at`, comme le « net
        // reversé » du tableau de bord ({@see PortfolioMetrics::netPaidOutByMonth()}) : un reversement
        // qui porte des pièces de plusieurs mois n'est compté, frais compris, que dans le mois où il
        // a été versé, et la somme des mois rejoint l'année. Brut et commission restent ventilés par
        // pièce de la période. Les frais d'un reversement pas encore versé n'entrent dans aucun mois.
        $paid = $this->payoutsPaidIn($agencyId, $ids, $start, $end, $avecLignes)->groupBy(fn (object $p) => (int) $p->landlord_id);
        $bills = ServiceProviderBill::query()
            ->whereIntegerInRaw('imputed_payout_id', $paid->flatten()->pluck('id')->all())
            // TCK-3982 — hors factures d'un bien gardé, que {@see PiecesGardees::partSql()} retranche du versé.
            ->where(fn (Builder $q) => PiecesGardees::horsFacturesGardees($q))
            ->orderBy('id')
            ->get()
            ->groupBy(fn (ServiceProviderBill $b) => (int) $b->imputed_payout_id);

        // TCK-2151 (P205.01, P205.03 ; ADR-0039, amendement du 2026-10-24, point 4) — la reprise est
        // la seule ligne négative d'un remboursement, au mois du remboursement : elle diminue le net
        // dû et le versé. Le reversement qui l'impute compte au versé AVANT reprise.
        $clawbacks = $this->clawbacks->datedIn('landlord_id', $ids, $start, $end, $agencyId, horsGardees: true)
            ->groupBy(fn (object $c) => (int) $c->landlord_id);

        // P351.03 (ADR-0159, point 5) — ce que l'agence lui doit hors d'une pièce, au jour où elle le doit.
        $credits = $this->credits->datedIn($agencyId, $ids, $start, $end)->groupBy(fn (object $c) => (int) $c->landlord_id);

        $figures = [];
        foreach ($ids as $id) {
            $ownCarrying = $carrying->get($id, collect());
            $ownPaid = $paid->get($id, collect());
            $ownLateFees = $lateFees->get($id, collect());
            $ownInvoices = $invoices->get($id, collect());
            $ownBills = $ownPaid->flatMap(fn (object $p) => $bills->get((int) $p->id, collect()))->sortBy('id')->values();
            $ownClawbacks = $clawbacks->get($id, collect());

            $computations = $this->calculator->computeByCurrency(
                $agency,
                $leasePayments->get($id, collect()),
                $bookingPayments->get($id, collect()),
                $ownBills,
                $this->retainedRates($pivots, $ownCarrying, $ownLateFees, $ownInvoices),
                $ownLateFees,
                $this->retainedAmounts($pivots, $ownCarrying, $ownInvoices),
                $ownInvoices,
                $avecLignes,
            );

            $own = PayoutCalculator::agencyCurrency($agency)->value;
            $computation = $computations[$own];
            foreach (array_diff_key($computations, [$own => true]) as $code => $other) {
                foreach ($other['lines'] as $set => $lines) {
                    array_push($computation['lines'][$set], ...array_map(fn (array $line): array => $line + ['currency' => $code], $lines));
                }
            }
            $computation['lines']['clawbacks'] = $ownClawbacks->map(fn (object $c): array => [
                'id' => (int) $c->id,
                'source_payout_id' => $c->source_payout_id !== null ? (int) $c->source_payout_id : null,
                // P351.01 — la commission d'une somme reçue par le bailleur : rien n'a été remboursé. Les autres parts gardent leur
                // ligne telle quelle, qu'un instantané déjà envoyé compare.
                ...(str_ends_with((string) $c->part, EncaissementDuBailleur::PART_COMMISSION) ? ['part' => $c->part] : []),
                'refunded_at' => CarbonImmutable::parse($c->refunded_at)->toIso8601String(),
                'refund_amount' => (float) $c->refund_amount,
                'commission_rate' => (float) $c->commission_rate,
                'commission' => (float) $c->commission_amount,
                'amount' => -(float) $c->amount,
                ...(($code = PayoutCalculator::currencyCodeOf($c->currency, $agency)) === $own ? [] : ['currency' => $code]),
            ])->values()->all();

            $ownCredits = $credits->get($id, collect());
            $computation['lines']['credits'] = PayoutCredits::lignes($ownCredits);

            $credited = $ownCredits->groupBy(fn (object $c): string => PayoutCalculator::currencyCodeOf($c->currency, $agency))
                ->map(fn (Collection $rows): float => round((float) $rows->sum(fn (object $c) => (float) $c->amount), 2));
            $clawedBack = $ownClawbacks->groupBy(fn (object $c): string => PayoutCalculator::currencyCodeOf($c->currency, $agency))
                ->map(fn (Collection $rows): float => round((float) $rows->sum(fn (object $c) => (float) $c->amount), 2));
            $paidOut = $ownPaid->groupBy(fn (object $p): string => PayoutCalculator::currencyCodeOf($p->currency, $agency))
                ->map(fn (Collection $rows): float => (float) $rows->sum(fn (object $p) => (float) $p->net_amount + (float) ($p->clawback_amount ?? 0) - (float) $p->part_gardee));
            $byCurrency = [];
            foreach (array_unique([...array_keys($computations), ...$clawedBack->keys(), ...$credited->keys(), ...$paidOut->keys()]) as $code) {
                $gathered = $computations[$code]['totals'] ?? ['gross' => 0.0, 'commission' => 0.0, 'fees' => 0.0, 'net' => 0.0];
                $taken = $clawedBack->get($code, 0.0);
                $byCurrency[$code] = array_merge($gathered, [
                    'net' => round($gathered['net'] - $taken + $credited->get($code, 0.0), 2),
                    'clawback' => $taken,
                    'credit' => $credited->get($code, 0.0),
                    'paid_out' => round($paidOut->get($code, 0.0) - $taken, 2),
                ]);
                // TCK-2649 (ADR-0100) — le reste à verser, calculé ICI et une seule fois : la fiche
                // bailleur et la page « Loyers » le lisent, jamais une soustraction côté front. Négatif
                // s'il a été trop versé, rendu tel quel (la reprise suit ADR-0039).
                $byCurrency[$code]['remaining_to_pay'] = self::remainingToPay($byCurrency[$code]);
            }

            $figures[$id] = [
                'computation' => $computation, 'carrying' => $ownCarrying, 'paid' => $ownPaid,
                'totals' => $byCurrency[$own],
                'others' => AmountsByCurrency::others($byCurrency, $own, self::TOTALS),
            ];
        }

        return $figures;
    }

    /**
     * TCK-2649 — `net − paid_out`, au centime. Public pour l'instantané d'avant ce champ
     * ({@see OwnerStatementSnapshots::served()}), qui le recompose sur ses propres totaux.
     *
     * TCK-2760 — sur les totaux d'une PÉRIODE, c'est l'écart du mois (`totals.remaining_to_pay`) ;
     * sur la fenêtre cumulée, c'est le solde au jour ({@see self::balances()}). Une seule formule.
     *
     * @param  array<string, mixed>  $totals
     */
    public static function remainingToPay(array $totals): float
    {
        return round((float) ($totals['net'] ?? 0) - (float) ($totals['paid_out'] ?? 0), 2);
    }

    /**
     * TCK-2649 — le prochain reversement AU BAILLEUR encore à venir ({@see PayoutStatus::upcoming()}),
     * le plus tôt programmé d'abord ; un reversement sans date passe après. Lu au jour, quelle que
     * soit la période : c'est un « prochain », pas un fait du mois.
     *
     * @return array{id: int, scheduled_at: ?string, payment_method: ?string, status: ?string, net_amount: float, currency: ?string, payout_method_kind: ?string, payout_method_masked: ?string, payout_method_source: ?string}|null
     */
    public function nextPayout(Agency $agency, User $landlord): ?array
    {
        $payout = Payout::query()
            ->with('payoutMethod')
            ->where('agency_id', $agency->id)
            ->where('landlord_id', $landlord->id)
            ->where('payee_role', PayeeRole::Landlord->value)
            ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::upcoming()))
            ->tap(fn (Builder $q) => PiecesGardees::horsReversementsGardes($q))
            ->orderByRaw('scheduled_at ASC NULLS LAST')
            ->orderBy('id')
            ->first();

        if ($payout === null) {
            return null;
        }
        // TCK-2915 — le compte du versement, MASQUÉ (ADR-0039 § 6), dans cet ordre : celui que le
        // reversement porte (`source: payout`) ; sinon la destination qu'il a déjà figée (`payout`) ;
        // sinon le moyen par défaut du bailleur VÉRIFIÉ pour cette agence (`source: default`) — la
        // seule destination qu'une approbation accepterait (`PayoutService::approve`,
        // `payout.unverified_destination`), donc celle où il partira tant que l'agence n'en fixe pas
        // d'autre. Aucun : `null` (espèces, chèque, ou rien de vérifié).
        [$kind, $masked, $source] = [null, null, null];
        if ($payout->payoutMethod !== null) {
            [$kind, $masked, $source] = [$payout->payoutMethod->kind?->value, $payout->payoutMethod->masked_identifier, 'payout'];
        } elseif (is_string($payout->metadata['destination_masked'] ?? null)) {
            [$masked, $source] = [$payout->metadata['destination_masked'], 'payout'];
        } elseif (($default = PayoutMethod::query()->where('user_id', $landlord->id)->verifiedFor((int) $agency->id)
            ->orderByDesc('is_default')->orderBy('id')->first()) !== null) {
            [$kind, $masked, $source] = [$default->kind?->value, $default->masked_identifier, 'default'];
        }

        return [
            'id' => (int) $payout->id,
            'scheduled_at' => $payout->scheduled_at?->toIso8601String(),
            'payment_method' => $payout->payment_method?->value,
            'status' => $payout->status?->value,
            'net_amount' => (float) $payout->net_amount,
            'currency' => $payout->currency?->value,
            'payout_method_kind' => $kind,
            'payout_method_masked' => $masked,
            'payout_method_source' => $source,
        ];
    }

    /**
     * Une ligne de `payouts[]`. TCK-2915 — `payment_method` (le moyen) et `nature` (TCK-2909 :
     * acompte, solde… ; `null` pour un reversement antérieur à la colonne).
     *
     * @return array<string, mixed>
     */
    public static function payoutRow(Payout $p, bool $paidInPeriod): array
    {
        return [
            'id' => $p->id,
            'reference_number' => $p->reference_number,
            'status' => $p->status?->value,
            'net_amount' => (float) $p->net_amount,
            'currency' => $p->currency?->value,
            'clawback_amount' => $p->clawback_amount !== null ? (float) $p->clawback_amount : null,
            'transaction_id' => $p->transaction_id,
            'processed_at' => $p->processed_at?->toIso8601String(),
            'paid_in_period' => $paidInPeriod,
            'payment_method' => $p->payment_method?->value,
            'nature' => $p->nature?->value,
        ];
    }

    /**
     * TCK-2649 — la ligne de chaque bien du bailleur dans l'agence : ceux qui ont bougé dans la
     * période (les lignes de {@see self::byProperty()}, en tête et dans leur ordre, chiffres
     * inchangés), puis ceux qui n'ont rien encaissé — un bien vacant ou en retard est justement
     * celui dont le bailleur veut la ligne. `has_movements` les distingue : le PDF n'imprime que
     * les premiers, comme avant.
     *
     * Chaque ligne gagne `title`, `tenant_name` (le locataire du bail le plus récent qui court sur
     * la période ; le relevé ne porte que les biens de CE bailleur, et ne s'ouvre qu'à lui et au
     * personnel de l'agence — `OwnerStatementPolicy`), `expected_rent` (les échéances de loyer non
     * annulées dues dans la période), `month_status` et `days_late` ({@see self::monthStatus()}).
     *
     * @param  array<int, array<string, array<string, float>>>  $moved  par bien, puis par devise ({@see self::amountsByProperty()})
     * @return list<array<string, mixed>>
     */
    private function properties(Agency $agency, User $landlord, CarbonImmutable $start, CarbonImmutable $end, array $moved): array
    {
        $leases = Lease::query()
            ->where('agency_id', $agency->id)
            ->where('landlord_id', $landlord->id)
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'leases', 'landlord_id'))
            ->whereIn('status', self::OCCUPYING_STATUSES)
            ->whereDate('start_date', '<=', $end->toDateString())
            ->with('tenant')
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->filter(fn (Lease $lease) => ($ends = self::effectiveEnd($lease)) === null || $ends >= $start->toDateString())
            ->groupBy('property_id');

        $dues = LeasePayment::query()
            ->select('lease_payments.*', 'leases.property_id AS statement_property_id')
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where('leases.agency_id', $agency->id)
            ->where('leases.landlord_id', $landlord->id)
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'leases', 'landlord_id'))
            ->where('lease_payments.payment_type', LeasePaymentType::Rent->value)
            ->where('lease_payments.status', '!=', PaymentStatus::Cancelled->value)
            ->whereBetween('lease_payments.due_date', [$start->toDateString(), $end->toDateString()])
            ->get()
            ->groupBy('statement_property_id');

        // Un bien archivé avant la période n'a plus de ligne, sauf s'il a encore un bail ou une échéance.
        $owned = Property::query()
            ->where('agency_id', $agency->id)
            ->where('user_id', $landlord->id)
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'properties', 'user_id'))
            ->where(fn ($q) => $q->whereNull('archived_at')->orWhere('archived_at', '>=', $start->startOfDay()))
            ->orderBy('id')
            ->pluck('id')
            ->all();

        $others = array_values(array_diff(array_unique([...$owned, ...$leases->keys()->all(), ...$dues->keys()->all()]), array_keys($moved)));
        sort($others);
        $own = PayoutCalculator::agencyCurrency($agency)->value;
        $rows = [];
        foreach ([...array_keys($moved), ...$others] as $id) {
            $amounts = $moved[$id] ?? [];
            foreach ($dues->get($id, collect()) as $due) {
                $code = PayoutCalculator::currencyCodeOf($due->currency, $agency);
                $amounts[$code]['expected_rent'] = ($amounts[$code]['expected_rent'] ?? 0.0) + (float) $due->amount;
            }
            $rows[] = [
                'property_id' => (int) $id,
                ...array_map(fn (string $key): float => (float) ($amounts[$own][$key] ?? 0), array_combine(self::PROPERTY_AMOUNTS, self::PROPERTY_AMOUNTS)),
                'has_movements' => isset($moved[$id]),
                'expected_rent' => AmountsByCurrency::of($amounts, $own, 'expected_rent'),
                ...AmountsByCurrency::others($amounts, $own, [...self::PROPERTY_AMOUNTS, 'expected_rent']),
            ];
        }

        // TCK-2915 — la vignette de chaque bien (sa première photo, jamais l'original, filigrane
        // respecté) : les biens et leurs médias en deux requêtes.
        $models = Property::withTrashed()->whereIn('id', array_column($rows, 'property_id'))->with('media')->get()->keyBy('id');
        WatermarkRequirement::attach($models);
        $reminders = $this->overdueReminders($dues);

        return array_map(function (array $row) use ($leases, $dues, $models, $reminders): array {
            $id = $row['property_id'];
            /** @var Collection<int, Lease> $propertyLeases */
            $propertyLeases = $leases->get($id, collect());
            $lease = $propertyLeases->first(fn (Lease $l) => in_array($l->status?->value, Lease::ONGOING_STATUSES, true)) ?? $propertyLeases->first();
            /** @var Collection<int, LeasePayment> $propertyDues */
            $propertyDues = $dues->get($id, collect());
            $property = $models->get($id);
            $photo = $property?->getFirstMedia('photos');

            return $row + [
                'title' => $property?->title,
                'tenant_name' => trim((string) $lease?->tenant?->full_name) ?: null,
                ...self::monthStatus($propertyDues, $lease !== null),
                // TCK-2915 — le bail de la ligne (« Bail LS-… ») et la vignette du bien.
                'lease_reference' => $lease?->reference_number,
                'photo_url' => $photo === null ? null : PublicPhotoUrl::upTo($photo, 'thumbnail', fn (): bool => $property->requiresWatermark()),
                'reminders' => $reminders[$id] ?? [],
            ];
        }, $rows);
    }

    /**
     * TCK-2915 (ADR-0105, amendement du 2026-11-15) — les relances NOTÉES par l'agence des échéances
     * de loyer en retard de la période, par bien, lues par {@see LeasePaymentReminderReader} (la
     * lecture unique) et projetées par LISTE BLANCHE : `{at, channel, by_name}`. Jamais la note
     * interne, ni le sujet, ni l'identifiant de l'auteur ; les rappels automatiques n'y sont pas
     * (le bailleur reçoit déjà le sien). De la plus récente à la plus ancienne.
     *
     * @param  Collection<int|string, Collection<int, LeasePayment>>  $dues  les échéances de la période, par bien
     * @return array<int, list<array{at: ?string, channel: ?string, by_name: ?string}>>
     */
    private function overdueReminders(Collection $dues): array
    {
        $today = OverdueInstalment::today();
        $overdue = $dues->flatten()
            ->filter(fn (LeasePayment $p): bool => OverdueInstalment::daysLate($p, $today) !== null)
            ->values();
        if ($overdue->isEmpty()) {
            return [];
        }
        $entries = app(LeasePaymentReminderReader::class)->forPayments(new EloquentCollection($overdue->all()));

        $out = [];
        foreach ($overdue as $payment) {
            foreach ($entries[$payment->id] ?? [] as $entry) {
                if ($entry['source'] !== 'manual') {
                    continue;
                }
                $out[(int) $payment->statement_property_id][] = [
                    'at' => $entry['at'],
                    'channel' => $entry['channel'],
                    'by_name' => $entry['by']['name'] ?? null,
                ];
            }
        }
        foreach ($out as &$list) {
            usort($list, fn (array $a, array $b): int => strcmp((string) $b['at'], (string) $a['at']));
        }

        return $out;
    }

    /** Le dernier jour d'occupation d'un bail : la sortie anticipée, sinon la résiliation, sinon le terme. */
    private static function effectiveEnd(Lease $lease): ?string
    {
        return $lease->early_termination_effective_date?->toDateString()
            ?? ($lease->status === LeaseStatus::Terminated ? $lease->terminated_at?->toDateString() : null)
            ?? $lease->end_date?->toDateString();
    }

    /**
     * TCK-2649 — l'état du loyer d'un bien sur la période, sur ses échéances de loyer non annulées.
     * TCK-2637 — la règle vit dans {@see RentMonthStatus::of()}, que lit aussi l'occupation d'un
     * bien (`current_month`) : une seule définition.
     *
     * @param  Collection<int, LeasePayment>  $dues
     * @return array{month_status: string, days_late: ?int}
     */
    private static function monthStatus(Collection $dues, bool $occupied): array
    {
        return RentMonthStatus::of($dues, $occupied);
    }

    /**
     * Les reversements AU BAILLEUR (jamais annulés ni échoués : ceux-là ont rendu leurs pièces) qui
     * portent au moins un encaissement de la période — de CE bailleur : un reversement d'un autre
     * qui porterait sa pièce (bien transféré, TCK-999) n'est pas le sien. Rangés par bailleur.
     *
     * @param  list<int>  $ids
     * @param  Collection<int, Collection<int, LeasePayment>>  $leasePayments
     * @param  Collection<int, Collection<int, BookingPayment>>  $bookingPayments
     * @param  Collection<int, Collection<int, LeasePayment>>  $lateFees  P206.01 — une pénalité reversée porte son reversement
     * @param  Collection<int, Collection<int, Invoice>>  $invoices  P355.01 — une facture reversée aussi
     * @return array{Collection<int, Collection<int, Payout>>, array{lease_payments: Collection<int, list<object>>, booking_payments: Collection<int, list<object>>}} les reversements par bailleur, et leurs lignes de pivot ({@see self::pivotsOf()})
     */
    private function payoutsCarrying(int $agencyId, array $ids, Collection $leasePayments, Collection $bookingPayments, Collection $lateFees, Collection $invoices, bool $avecLignes = true): array
    {
        $leaseIds = $leasePayments->flatten()->pluck('id')->all();
        $bookingIds = $bookingPayments->flatten()->pluck('id')->all();
        $lateFeePayoutIds = $lateFees->flatten()->pluck('late_fee_payout_id')
            ->concat($invoices->flatten()->pluck('landlord_payout_id'))->filter()->unique()->values()->all();

        $candidates = Payout::query()
            ->where('agency_id', $agencyId)
            ->whereIn('landlord_id', $ids)
            ->where('payee_role', PayeeRole::Landlord->value)
            ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::holdingItems()))
            ->where(function ($q) use ($leaseIds, $bookingIds, $lateFeePayoutIds): void {
                $q->whereIn('id', DB::table('payout_lease_payment')->whereIn('lease_payment_id', $leaseIds ?: [0])->select('payout_id'))
                    ->orWhereIn('id', DB::table('payout_booking_payment')->whereIn('booking_payment_id', $bookingIds ?: [0])->select('payout_id'))
                    ->orWhereIn('id', $lateFeePayoutIds ?: [0]);
            })
            ->orderBy('id')
            // TCK-4104 — des lignes nues pour les seuls totaux, comme {@see self::pieces()}.
            ->when(! $avecLignes, fn (Builder $q) => $q->select(['id', 'landlord_id', 'status'])->toBase())
            ->get();
        if ($candidates->isEmpty()) {
            return [collect(), $this->pivotsOf($candidates)];
        }

        // TCK-4104 — les lignes de pivot se lisent une fois, pour dire qui porte quoi ici et les taux copiés ensuite.
        $pivots = $this->pivotsOf($candidates);

        // TCK-4104 — rangés par bailleur une fois : les filtrer tous pour chaque bailleur coûtait (bailleurs × reversements).
        $candidatesOf = $candidates->groupBy(fn (object $p): int => (int) $p->landlord_id);
        $carrying = collect();
        foreach ($ids as $id) {
            if (! $candidatesOf->has($id)) {
                continue;
            }
            $ownLease = $leasePayments->get($id, collect())->pluck('id')->flip();
            $ownBooking = $bookingPayments->get($id, collect())->pluck('id')->flip();
            $ownFeePayouts = $lateFees->get($id, collect())->pluck('late_fee_payout_id')
                ->concat($invoices->get($id, collect())->pluck('landlord_payout_id'))->filter()->flip();
            $own = $candidatesOf->get($id)->filter(fn (object $p) => (
                self::porte($pivots['lease_payments'][$p->id] ?? [], $ownLease)
                || self::porte($pivots['booking_payments'][$p->id] ?? [], $ownBooking)
                || $ownFeePayouts->has($p->id)
            ))->values();
            if ($own->isNotEmpty()) {
                $carrying->put($id, $own);
            }
        }

        return [$carrying, $pivots];
    }

    /**
     * @param  iterable<object>  $lignes  les lignes de pivot d'un reversement
     * @param  Collection<int, int>  $pieces  les pièces cherchées, en clés
     */
    private static function porte(iterable $lignes, Collection $pieces): bool
    {
        foreach ($lignes as $ligne) {
            if ($pieces->has($ligne->item_id)) {
                return true;
            }
        }

        return false;
    }

    /**
     * P177.03 (TCK-2041) — les reversements AU BAILLEUR versés (`completed`) dans la période, par
     * `processed_at`, la règle de {@see PortfolioMetrics::netPaidOutByMonth()}.
     *
     * @param  list<int>  $ids
     * @return Collection<int, Payout>
     */
    private function payoutsPaidIn(int $agencyId, array $ids, CarbonImmutable $start, CarbonImmutable $end, bool $avecLignes = true): Collection
    {
        return Payout::query()
            ->where('payouts.agency_id', $agencyId)
            ->whereIn('payouts.landlord_id', $ids)
            ->where('payouts.payee_role', PayeeRole::Landlord->value)
            ->where('payouts.status', PayoutStatus::Completed->value)
            ->whereBetween('payouts.processed_at', [$start->startOfDay(), $end->endOfDay()])
            ->select($avecLignes ? 'payouts.*' : ['payouts.id', 'payouts.landlord_id', 'payouts.currency', 'payouts.net_amount', 'payouts.clawback_amount'])
            // TCK-3982 — les pièces d'un bien gardé par l'agence ne sont pas au bailleur : leur part se retranche du versé.
            ->tap(fn (Builder $q) => PiecesGardees::avecLaPartGardee($q))
            ->orderBy('payouts.id')
            ->when(! $avecLignes, fn (Builder $q) => $q->toBase())
            ->get();
    }

    /**
     * Les lignes de pivot des reversements cités : le taux et le montant que chacun a copiés sur
     * ses pièces (TCK-2017), en une lecture par pivot pour tous les bailleurs.
     *
     * @param  Collection<int, Payout>  $payouts
     * @return array{lease_payments: Collection<int, list<object>>, booking_payments: Collection<int, list<object>>} par reversement
     */
    private function pivotsOf(Collection $payouts): array
    {
        $ids = $payouts->pluck('id')->unique()->values()->all();
        $pivots = [];
        foreach (['lease_payments' => ['payout_lease_payment', 'lease_payment_id'], 'booking_payments' => ['payout_booking_payment', 'booking_payment_id']] as $set => [$pivot, $column]) {
            $parReversement = [];
            $lignes = $ids === [] ? [] : DB::table($pivot)
                ->whereIntegerInRaw('payout_id', $ids)
                ->orderBy('payout_id')
                ->get(['payout_id', $column.' AS item_id', 'commission_rate', 'amount']);
            foreach ($lignes as $ligne) {
                $parReversement[$ligne->payout_id][] = $ligne;
            }
            $pivots[$set] = collect($parReversement);
        }

        return $pivots;
    }

    /**
     * Les lignes de pivot de ces reversements-là, dans l'ordre des reversements.
     *
     * @param  Collection<int, list<object>>  $pivot  par reversement
     * @param  Collection<int, Payout>  $payouts
     * @return Collection<int, object>
     */
    private static function lignesDe(Collection $pivot, Collection $payouts): Collection
    {
        $lignes = [];
        foreach ($payouts->sortBy('id') as $payout) {
            foreach ($pivot->get($payout->id, []) as $ligne) {
                $lignes[] = $ligne;
            }
        }

        return collect($lignes);
    }

    /**
     * P177.02 (TCK-2017) — le taux que chaque reversement a appliqué à ses pièces, copié dans le pivot à
     * sa création : la commission d'un mois reversé ne se recalcule pas au taux d'agence du jour. Une
     * ligne de pivot sans copie (antérieure à la copie) n'y figure pas, et suit le taux du jour.
     * Seuls les reversements de CE bailleur comptent.
     *
     * P206.01 — la pénalité reversée garde de même le taux copié sur sa ligne
     * (`late_fee_payout_commission_rate`).
     *
     * @param  array{lease_payments: Collection<int, list<object>>, booking_payments: Collection<int, list<object>>}  $pivots
     * @param  Collection<int, Payout>  $payouts
     * @param  Collection<int, LeasePayment>  $lateFees
     * @param  Collection<int, Invoice>  $invoices
     * @return array{lease_payments: array<int, float>, booking_payments: array<int, float>, late_fees: array<int, float>, lease_invoices: array<int, float>}
     */
    private function retainedRates(array $pivots, Collection $payouts, Collection $lateFees, Collection $invoices): array
    {
        $rates = [];
        foreach (['lease_payments', 'booking_payments'] as $set) {
            $rates[$set] = self::lignesDe($pivots[$set], $payouts)
                ->filter(fn (object $r) => $r->commission_rate !== null)
                ->mapWithKeys(fn (object $r): array => [(int) $r->item_id => (float) $r->commission_rate])
                ->all();
        }

        $rates['late_fees'] = $lateFees
            ->filter(fn (object $fee): bool => $fee->late_fee_payout_id !== null && $fee->late_fee_payout_commission_rate !== null)
            ->mapWithKeys(fn (object $fee): array => [(int) $fee->id => (float) $fee->late_fee_payout_commission_rate])
            ->all();
        $rates['lease_invoices'] = $invoices->whereNotNull('landlord_payout_commission_rate')
            ->mapWithKeys(fn (Invoice $i): array => [(int) $i->id => (float) $i->landlord_payout_commission_rate])
            ->all();

        return $rates;
    }

    /**
     * TCK-2151 (P177.01) — le montant que chaque reversement VERSÉ a pris de ses pièces, copié dans
     * le pivot à sa création (TCK-2017). Une ligne sans copie n'y figure pas, et se lit au jour.
     *
     * @param  array{lease_payments: Collection<int, list<object>>, booking_payments: Collection<int, list<object>>}  $pivots
     * @param  Collection<int, Payout>  $payouts
     * @param  Collection<int, Invoice>  $invoices
     * @return array{lease_payments: array<int, float>, booking_payments: array<int, float>, lease_invoices: array<int, float>}
     */
    private function retainedAmounts(array $pivots, Collection $payouts, Collection $invoices): array
    {
        $verses = $payouts->filter(fn (object $p) => $p->status === PayoutStatus::Completed || $p->status === PayoutStatus::Completed->value);
        $completed = $verses->pluck('id')->flip();
        $amounts = [];
        foreach (['lease_payments', 'booking_payments'] as $set) {
            $amounts[$set] = self::lignesDe($pivots[$set], $verses)
                ->filter(fn (object $r) => $r->amount !== null)
                ->mapWithKeys(fn (object $r): array => [(int) $r->item_id => (float) $r->amount])
                ->all();
        }
        $amounts['lease_invoices'] = $invoices->filter(fn (Invoice $i): bool => $completed->has($i->landlord_payout_id) && $i->landlord_payout_amount !== null)
            ->mapWithKeys(fn (Invoice $i): array => [(int) $i->id => (float) $i->landlord_payout_amount])
            ->all();

        return $amounts;
    }

    /**
     * Les montants de chaque bien qui a bougé dans la période, par devise (P268.01), dans l'ordre des lignes.
     *
     * @param  array<string, list<array<string, mixed>>>  $lines
     * @return array<int, array<string, array<string, float>>>
     */
    private function amountsByProperty(Agency $agency, array $lines): array
    {
        $rows = [];
        $add = function (array $line, float $collected, float $commission, float $fees) use (&$rows, $agency): void {
            $code = $line['currency'] ?? PayoutCalculator::agencyCurrency($agency)->value;
            $row = &$rows[$line['property_id']][$code];
            $row ??= array_fill_keys(self::PROPERTY_AMOUNTS, 0.0);
            $row['collected'] += $collected;
            $row['commission'] += $commission;
            $row['fees'] += $fees;
            $row['net'] = $row['collected'] - $row['commission'] - $row['fees'];
        };
        foreach (['lease_payments', 'booking_payments', 'late_fees', 'lease_invoices'] as $set) {
            foreach ($lines[$set] as $line) {
                $add($line, $line['amount'], $line['commission'], 0.0);
            }
        }
        foreach ($lines['service_provider_bills'] as $line) {
            $add($line, 0.0, 0.0, $line['amount']);
        }

        return $rows;
    }

    /**
     * P206.03 (ADR-0057, amendement du 2026-10-24, point 3) — les pénalités à recouvrer des échéances
     * de la période, à part de l'impayé, qui ne les compte pas. Mêmes baux et mêmes types que
     * {@see self::unpaid()}.
     *
     * @return array{count: int, amount: float, other_currencies?: list<array{currency: string, amount: float}>}
     */
    private function lateFeesOutstanding(Agency $agency, User $landlord, CarbonImmutable $start, CarbonImmutable $end): array
    {
        $rows = CollectedPayments::lateFeesOutstanding()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where('leases.agency_id', $agency->id)
            ->where('leases.landlord_id', $landlord->id)
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'leases', 'landlord_id'))
            ->whereIn('lease_payments.payment_type', array_map(fn (LeasePaymentType $t) => $t->value, PayoutCalculator::LEASE_TYPES))
            ->whereBetween('lease_payments.due_date', [$start->toDateString(), $end->toDateString()])
            ->toBase()
            ->selectRaw('lease_payments.currency, COUNT(*) AS n, COALESCE(SUM('.CollectedPayments::LATE_FEE_OUTSTANDING_SQL.'), 0) AS total')
            ->groupBy('lease_payments.currency')
            ->get();

        return $this->countAndAmounts($agency, $rows);
    }

    /**
     * Les loyers échus dans la période et non encaissés. « Échu » = dû avant aujourd'hui, et un bail
     * supprimé ne compte pas : les deux règles de {@see PortfolioMetrics::overdue()}
     * (P93.02, TCK-1175). Les types restent ceux du relevé ({@see PayoutCalculator::LEASE_TYPES}).
     *
     * @return array{as_of: string, count: int, amount: float, other_currencies?: list<array{currency: string, amount: float}>}
     */
    private function unpaid(Agency $agency, User $landlord, CarbonImmutable $start, CarbonImmutable $end): array
    {
        $rows = CollectedPayments::leaseOwed()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where('leases.agency_id', $agency->id)
            ->where('leases.landlord_id', $landlord->id)
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'leases', 'landlord_id'))
            ->whereIn('lease_payments.payment_type', array_map(fn (LeasePaymentType $t) => $t->value, PayoutCalculator::LEASE_TYPES))
            ->whereBetween('lease_payments.due_date', [$start->toDateString(), $end->toDateString()])
            ->whereDate('lease_payments.due_date', '<', now()->toDateString())
            ->toBase()
            // verif-595 passe 2 — le reste dû, la règle des tuiles Impayés et de la balance âgée.
            ->selectRaw('lease_payments.currency, COUNT(*) AS n, COALESCE(SUM('.CollectedPayments::OWED_REMAINING_SQL.'), 0) AS total')
            ->groupBy('lease_payments.currency')
            ->get();

        return [
            // P177.06 (TCK-1785) — le jour où « échu » a été jugé : un mois passé voit ses impayés
            // baisser à mesure que les loyers se règlent, le relevé dit donc à quelle date il les lit.
            'as_of' => now()->toDateString(),
            ...$this->countAndAmounts($agency, $rows),
        ];
    }

    /**
     * Le compte de toutes les devises, et un montant par devise.
     *
     * @param  Collection<int, object>  $rows  `currency`, `n`, `total`
     * @return array{count: int, amount: float, other_currencies?: list<array{currency: string, amount: float}>}
     */
    private function countAndAmounts(Agency $agency, Collection $rows): array
    {
        $own = PayoutCalculator::agencyCurrency($agency)->value;
        $byCurrency = AmountsByCurrency::fromRows($rows, ['amount' => 'total']);

        return [
            'count' => (int) $rows->sum('n'),
            'amount' => AmountsByCurrency::of($byCurrency, $own),
            ...AmountsByCurrency::others($byCurrency, $own),
        ];
    }
}
