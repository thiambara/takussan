<?php

namespace App\Services\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Booking;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentProvider;
use App\Models\IntegrationWebhookLog;
use App\Models\Lease;
use App\Models\LeasePayment;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-602 — la supervision des paiements par la console : ce qui a échoué, ce qui est en retard, et
 * les webhooks qui n'ont rien apparié. **Une seule définition de « en échec »**, lue par la liste
 * ET par les compteurs :
 *
 * - `lease_payments` : `metadata.gateway.last_failed_at` posé DANS la période, sur une ligne que rien
 *   n'a réglée depuis (ADR-0160, point 8) — et JAMAIS `status = failed`, qu'une échéance n'écrit plus depuis TCK-593. Une
 *   ligne rouverte par la migration de 593 (`reopened_from_failed_at`, sans `last_failed_at`) ne
 *   compte pas. Le fournisseur est `metadata.gateway.provider`.
 * - `booking_payments` : la même date, sur l'acompte (ADR-0160, point 8). Un acompte payé depuis, sur la même ligne ou sur
 *   une autre de même nature, n'est plus à suivre.
 *
 * « En retard » (TCK-1432) : une échéance de loyer que `LeasePayment::overdue()` dit en retard —
 * `late`, ou `pending`/`partially_paid` échue —, dont l'échéance tombe dans la période. Le seul
 * écrivain de `late` est la pénalité : un bail sans pénalité n'aurait sinon jamais rien compté.
 * Un paiement de réservation n'est jamais « en retard » ici : il n'a pas d'échéance, et rien ne
 * lui écrit `late`. Définir son retard demanderait une colonne d'échéance.
 *
 * P198.05 (TCK-2034) — une restitution de caution n'est jamais « en retard » : c'est l'agence qui la
 * doit au locataire, pas une échéance à payer (`LeasePayment::isOverdue()`, `features.md`). Échue et
 * non versée, elle paraît sous son propre motif, `refund_due` (« restitution échue »), lu par la même
 * règle d'échéance que `LeasePayment::overdue()`. Aucun motif ne lit une échéance d'un bail supprimé.
 *
 * ADR-0159, point 7 — `duplicate_refund` : un doublon que la PLATEFORME a encaissé et n'a pas rendu, sur une échéance, un acompte ou
 * une facture. Le montant est ce qui reste à rendre. Ces lignes ignorent la période : une somme due ne vieillit pas hors de la file.
 */
class PaymentSupervisionService
{
    public const STATUS_FAILED = 'failed';

    public const STATUS_LATE = 'late';

    public const STATUS_REFUND_DUE = 'refund_due';

    public const STATUS_DUPLICATE_REFUND = 'duplicate_refund';

    /** Les fenêtres des compteurs, en jours. */
    public const SUMMARY_WINDOWS = [7, 30];

    /** TCK-3042 — les tris de la liste, en liste blanche : la clé d'URL → l'ordre SQL (jamais interpolé depuis la requête). */
    public const SORTS = ['-days_late', '-amount', '-event_at'];

    /** TCK-3042 — `filter[provider]=none` : les lignes dont aucun fournisseur n'est connu (« Sans fournisseur »). */
    public const PROVIDER_NONE = 'none';

    /** TCK-3042 — le fuseau des jours de retard : celui de Dakar, quel que soit celui du serveur. */
    public const TIMEZONE = 'Africa/Dakar';

    /**
     * @param  array{status?: string|list<string>|null, provider?: ?string, agency_id?: ?int}  $filters
     */
    public function list(array $filters, CarbonInterface $from, CarbonInterface $to, int $perPage, ?string $sort = null): LengthAwarePaginator
    {
        $statuses = $this->statuses($filters['status'] ?? null);
        // TCK-3042 — sans motif (ou avec plusieurs) : le retard d'abord, puis le montant ; un motif seul garde l'ordre
        // historique (le plus récent d'abord).
        $sort ??= count($statuses) === 1 ? '-event_at' : '-days_late';
        $daysLate = 'CASE WHEN p.due_date IS NULL OR p.due_date >= ?::date THEN NULL ELSE (?::date - p.due_date) END';
        $today = $to->copy()->setTimezone(self::TIMEZONE)->toDateString();

        $query = $this->filtered($filters, $from, $to)
            ->select('p.*')
            ->selectRaw("{$daysLate} AS days_late", [$today, $today]);

        match ($sort) {
            '-days_late' => $query->orderByRaw("{$daysLate} DESC NULLS LAST", [$today, $today])
                ->orderByRaw('p.amount DESC NULLS LAST')
                ->orderByDesc('p.event_at'),
            '-amount' => $query->orderByRaw('p.amount DESC NULLS LAST')->orderByDesc('p.event_at'),
            default => $query->orderByDesc('p.event_at'),
        };

        // Les identifiants se recoupent d'une table à l'autre : le type départage.
        return $query->orderBy('p.type')->orderByDesc('p.id')->paginate($perPage);
    }

    /**
     * TCK-3042 — le total de TOUT l'ensemble filtré (pas de la page), par devise : « Total des 9 lignes : 12 640 000 F ».
     *
     * @param  array{status?: string|list<string>|null, provider?: ?string, agency_id?: ?int}  $filters
     * @return list<array{currency: ?string, amount: string, count: int}>
     */
    public function totals(array $filters, CarbonInterface $from, CarbonInterface $to): array
    {
        return $this->filtered($filters, $from, $to)
            ->groupBy('p.currency')
            ->selectRaw('p.currency, COALESCE(SUM(p.amount), 0) AS amount, COUNT(*) AS n')
            ->orderBy('p.currency')
            ->get()
            ->map(fn (object $row): array => ['currency' => $row->currency, 'amount' => (string) $row->amount, 'count' => (int) $row->n])
            ->all();
    }

    /**
     * L'union des motifs demandés, filtrée — la MÊME pour la liste et pour son total.
     *
     * @param  array{status?: string|list<string>|null, provider?: ?string, agency_id?: ?int}  $filters
     */
    private function filtered(array $filters, CarbonInterface $from, CarbonInterface $to): Builder
    {
        $statuses = $this->statuses($filters['status'] ?? null);
        $all = $statuses === [];
        $parts = [];
        if ($all || in_array(self::STATUS_FAILED, $statuses, true)) {
            $parts[] = $this->failedLeasePayments($from, $to);
            $parts[] = $this->failedBookingPayments($from, $to);
        }
        if ($all || in_array(self::STATUS_LATE, $statuses, true)) {
            $parts[] = $this->lateLeasePayments($from, $to);
        }
        if ($all || in_array(self::STATUS_REFUND_DUE, $statuses, true)) {
            $parts[] = $this->dueDepositRefunds($from, $to);
        }
        if ($all || in_array(self::STATUS_DUPLICATE_REFUND, $statuses, true)) {
            $parts[] = $this->duplicateRefunds();
        }

        $union = array_shift($parts);
        foreach ($parts as $part) {
            $union->unionAll($part);
        }

        $query = DB::query()->fromSub($union, 'p');
        if (($filters['provider'] ?? null) === self::PROVIDER_NONE) {
            $query->whereNull('p.provider');
        } elseif (! empty($filters['provider'])) {
            $query->where('p.provider', $filters['provider']);
        }
        if (! empty($filters['agency_id'])) {
            $query->where('p.agency_id', (int) $filters['agency_id']);
        }

        return $query;
    }

    /**
     * TCK-3042 — `filter[status]` accepte une liste (`failed,late` : « tout ce qui est à suivre », sans les
     * restitutions). Absent ou vide : tous les motifs, comme avant.
     *
     * @param  string|list<string>|null  $status
     * @return list<string>
     */
    private function statuses(string|array|null $status): array
    {
        $values = is_array($status) ? $status : explode(',', (string) $status);

        return array_values(array_unique(array_filter(array_map('trim', $values), fn (string $v): bool => $v !== '')));
    }

    /**
     * Par fenêtre (7 et 30 jours) et par fournisseur : en échec, en retard, webhooks non appariés.
     *
     * TCK-3042 — un paiement dont le fournisseur est inconnu (une échéance que rien n'a encore tenté de régler) est
     * compté sous la clé `none` (« sans fournisseur ») : il était ignoré, et le compte « En retard » mentait.
     *
     * @return array<string, array<string, array{failed: int, late: int, unmatched: int}>>
     */
    public function summary(CarbonInterface $now): array
    {
        $summary = [];
        foreach (self::SUMMARY_WINDOWS as $days) {
            $from = $now->copy()->subDays($days);
            $byProvider = [];
            foreach (PaymentProvider::cases() as $provider) {
                $byProvider[$provider->value] = ['failed' => 0, 'late' => 0, 'unmatched' => 0];
            }
            // TCK-3042 — « sans fournisseur ».
            $byProvider[self::PROVIDER_NONE] = ['failed' => 0, 'late' => 0, 'unmatched' => 0];

            foreach ([
                'failed' => [$this->failedLeasePayments($from, $now), $this->failedBookingPayments($from, $now)],
                'late' => [$this->lateLeasePayments($from, $now)],
            ] as $metric => $queries) {
                foreach ($queries as $q) {
                    $provider = "COALESCE(p.provider, '".self::PROVIDER_NONE."')";
                    foreach (DB::query()->fromSub($q, 'p')->groupByRaw($provider)->selectRaw("{$provider} AS provider, COUNT(*) AS n")->get() as $row) {
                        $byProvider[$row->provider] ??= ['failed' => 0, 'late' => 0, 'unmatched' => 0];
                        $byProvider[$row->provider][$metric] += (int) $row->n;
                    }
                }
            }

            foreach ($this->unmatchedWebhooks($from)->groupBy('provider')->selectRaw('provider, COUNT(*) AS n')->get() as $row) {
                $byProvider[$row->provider] ??= ['failed' => 0, 'late' => 0, 'unmatched' => 0];
                $byProvider[$row->provider]['unmatched'] += (int) $row->n;
            }

            $summary["last_{$days}_days"] = $byProvider;
        }

        return $summary;
    }

    /**
     * TCK-3042 — les quatre chiffres-filtres de la page, par fenêtre : compte et montant (par devise, chaîne décimale)
     * de chaque motif, sur TOUTES les lignes — fournisseur connu ou non —, par les mêmes requêtes que la liste. Le plus
     * ancien en échec (« plus ancien : 2 h ») et le dernier non apparié reçu (« reçu à 09:14 »).
     *
     * @return array<string, array<string, array<string, mixed>>>
     */
    public function totalsByWindow(CarbonInterface $now): array
    {
        $totals = [];
        // Un trop-payé reste dû quelle que soit la fenêtre : compté une fois (TCK-4104).
        $duplicates = $this->duplicateRefundsQueue();
        foreach (self::SUMMARY_WINDOWS as $days) {
            $from = $now->copy()->subDays($days);
            $unmatched = $this->unmatchedWebhooks($from)->toBase()->selectRaw('COUNT(*) AS n, MAX(created_at) AS latest_at')->first();
            $totals["last_{$days}_days"] = [
                'late' => $this->metric($this->lateLeasePayments($from, $now)),
                'failed' => $this->metric($this->failedLeasePayments($from, $now)->unionAll($this->failedBookingPayments($from, $now))),
                'refund_due' => $this->metric($this->dueDepositRefunds($from, $now)),
                'duplicate_refund' => $duplicates,
                'unmatched' => [
                    'count' => (int) ($unmatched->n ?? 0),
                    'latest_at' => $unmatched->latest_at !== null ? BaseResource::instantOnWire(CarbonImmutable::parse($unmatched->latest_at)) : null,
                ],
            ];
        }

        return $totals;
    }

    /** @return array{count: int, amount: array<string, string>, oldest_at: ?string} */
    private function metric(Builder $union): array
    {
        $rows = DB::query()->fromSub($union, 'p')
            ->groupBy('p.currency')
            ->selectRaw('p.currency, COUNT(*) AS n, COALESCE(SUM(p.amount), 0) AS amount, MIN(p.event_at) AS oldest_at')
            ->get();
        $oldest = $rows->pluck('oldest_at')->filter()->min();

        return [
            'count' => (int) $rows->sum('n'),
            'amount' => $rows->mapWithKeys(fn (object $r): array => [(string) ($r->currency ?? '') => (string) $r->amount])->all(),
            'oldest_at' => $oldest !== null ? BaseResource::instantOnWire(CarbonImmutable::parse($oldest)) : null,
        ];
    }

    /** Les webhooks de paiement authentifiés, traités, qui n'ont rien apparié — la règle du résumé et de l'accueil. */
    private function unmatchedWebhooks(CarbonInterface $from): \Illuminate\Database\Eloquent\Builder
    {
        return IntegrationWebhookLog::query()
            ->where('channel', IntegrationWebhookLog::CHANNEL_PAYMENT)
            ->where('status', IntegrationWebhookLog::STATUS_PROCESSED)
            ->where('matched_count', 0)
            ->where('created_at', '>=', $from);
    }

    /**
     * TCK-3038 — la file « Paiements en échec » de l'accueil de la console : le nombre, le plus ancien et le montant
     * des paiements en échec de la fenêtre, par LA définition de la liste ({@see self::list()}, `status=failed`).
     * Un montant par devise, jamais additionnés (P328.04, TCK-3854).
     *
     * @return array{count: int, amount: array<string, string>, oldest_at: ?string}
     */
    public function failedQueue(CarbonInterface $from, CarbonInterface $to): array
    {
        return $this->metric($this->failedLeasePayments($from, $to)->unionAll($this->failedBookingPayments($from, $to)));
    }

    /**
     * ADR-0159, point 7 — la file « Trop-payés à rembourser » de l'accueil : les doublons encaissés par la plateforme.
     *
     * @return array{count: int, amount: array<string, string>, oldest_at: ?string}
     */
    public function duplicateRefundsQueue(): array
    {
        return $this->metric($this->duplicateRefunds());
    }

    /**
     * TCK-3038 — la file « Webhooks non appariés » de l'accueil : la règle du résumé ({@see self::summary()}).
     *
     * @return array{count: int, oldest_at: ?string}
     */
    public function unmatchedWebhooksQueue(CarbonInterface $from): array
    {
        $row = IntegrationWebhookLog::query()
            ->where('channel', IntegrationWebhookLog::CHANNEL_PAYMENT)
            ->where('status', IntegrationWebhookLog::STATUS_PROCESSED)
            ->where('matched_count', 0)
            ->where('created_at', '>=', $from)
            ->toBase()
            ->selectRaw('COUNT(*) AS n, MIN(created_at) AS oldest_at')
            ->first();

        return ['count' => (int) ($row->n ?? 0), 'oldest_at' => $row->oldest_at ?? null];
    }

    private function failedLeasePayments(CarbonInterface $from, CarbonInterface $to): Builder
    {
        $failedAt = "NULLIF(lp.metadata->'gateway'->>'last_failed_at', '')::timestamptz";

        return $this->leaseBase(self::STATUS_FAILED, $failedAt)
            // TCK-4104 — dit au planificateur ce que le BETWEEN implique déjà : l'index partiel des échecs.
            ->whereRaw("lp.metadata->'gateway'->>'last_failed_at' IS NOT NULL")
            ->whereNotIn('lp.status', ['paid', 'refunded'])
            ->whereRaw("{$failedAt} BETWEEN ? AND ?", [$from, $to]);
    }

    private function lateLeasePayments(CarbonInterface $from, CarbonInterface $to): Builder
    {
        return $this->leaseBase(self::STATUS_LATE, 'lp.due_date::timestamptz')
            ->whereIn('lp.id', LeasePayment::query()->overdue()->exceptDepositRefunds()->select('lease_payments.id'))
            ->whereBetween('lp.due_date', [$from->toDateString(), $to->toDateString()]);
    }

    private function dueDepositRefunds(CarbonInterface $from, CarbonInterface $to): Builder
    {
        return $this->leaseBase(self::STATUS_REFUND_DUE, 'lp.due_date::timestamptz')
            ->whereIn('lp.id', LeasePayment::query()->overdue()
                ->where('lease_payments.payment_type', LeasePaymentType::DepositRefund->value)
                ->select('lease_payments.id'))
            ->whereBetween('lp.due_date', [$from->toDateString(), $to->toDateString()]);
    }

    private function failedBookingPayments(CarbonInterface $from, CarbonInterface $to): Builder
    {
        $failedAt = "NULLIF(bp.metadata->'gateway'->>'last_failed_at', '')::timestamptz";

        return $this->bookingBase(self::STATUS_FAILED, $failedAt)
            ->whereRaw("bp.metadata->'gateway'->>'last_failed_at' IS NOT NULL")
            ->whereRaw("{$failedAt} BETWEEN ? AND ?", [$from, $to])
            ->whereNotExists(fn (Builder $q) => $q->from('booking_payments as regle')
                ->whereColumn('regle.booking_id', 'bp.booking_id')
                ->whereColumn('regle.payment_type', 'bp.payment_type')
                ->whereNull('regle.deleted_at')
                ->whereIn('regle.status', ['paid', 'refunded'])
                // Une encaisse à la main garde sa date effective, parfois antérieure : la création de la ligne compte aussi.
                ->whereRaw("(regle.id = bp.id OR regle.paid_at >= {$failedAt} OR regle.created_at >= {$failedAt})"));
    }

    private function duplicateRefunds(): Builder
    {
        $avecReste = fn (Builder $base, string $alias): Builder => $base
            // TCK-4104 — sans doublon noté, rien à déplier : l'index partiel des trop-payés.
            ->whereRaw("{$alias}.metadata->'gateway_duplicate_payment' IS NOT NULL")
            ->joinLateral(DB::query()
                ->fromRaw("jsonb_array_elements(CASE WHEN jsonb_typeof({$alias}.metadata->'gateway_duplicate_payment') = 'array' THEN {$alias}.metadata->'gateway_duplicate_payment' ELSE '[]'::jsonb END) AS e(v)")
                ->whereRaw("e.v->>'by_platform' = 'true' AND e.v->>'refunded_at' IS NULL")
                ->selectRaw("COUNT(*) AS n, MIN((e.v->>'at')::timestamptz) AS depuis, SUM(GREATEST((e.v->>'amount')::numeric - COALESCE((e.v->>'refunded_amount')::numeric, 0), 0)) AS reste"), 'doublon')
            ->where('doublon.n', '>', 0);

        return $avecReste($this->leaseBase(self::STATUS_DUPLICATE_REFUND, 'doublon.depuis', 'doublon.reste'), 'lp')
            ->unionAll($avecReste($this->bookingBase(self::STATUS_DUPLICATE_REFUND, 'doublon.depuis', 'doublon.reste'), 'bp'))
            ->unionAll($avecReste($this->invoiceBase(self::STATUS_DUPLICATE_REFUND, 'doublon.depuis', 'doublon.reste'), 'i'));
    }

    private function leaseBase(string $kind, string $eventAt, string $amount = 'lp.amount'): Builder
    {
        // Un trop-payé n'a pas d'échéance : la date de la ligne n'en ferait pas un retard.
        $echeance = $kind === self::STATUS_DUPLICATE_REFUND ? 'NULL::date' : 'lp.due_date';

        // TCK-3042 — l'agence, le bien et le locataire NOMMÉS, par jointure (aucune requête par ligne). Jointures
        // externes : une fiche absente ne retire pas la ligne du compte.
        return DB::table('lease_payments as lp')
            ->join('leases as l', 'l.id', '=', 'lp.lease_id')
            ->leftJoin('agencies as ag', 'ag.id', '=', 'l.agency_id')
            ->leftJoin('properties as pr', 'pr.id', '=', 'l.property_id')
            ->leftJoin('customers as cu', 'cu.id', '=', 'l.tenant_id')
            ->whereNull('lp.deleted_at')
            ->whereNull('l.deleted_at')
            ->selectRaw("'lease_payment' AS type, ? AS reason, lp.id, lp.reference_number, lp.status, {$this->provider('lp')} AS provider, {$amount} AS amount, lp.currency, l.agency_id, {$eventAt} AS event_at, {$echeance} AS due_date, {$this->named()}", [$kind]);
    }

    private function bookingBase(string $kind, string $eventAt, string $amount = 'bp.amount'): Builder
    {
        return DB::table('booking_payments as bp')
            ->join('bookings as b', 'b.id', '=', 'bp.booking_id')
            ->whereNull('bp.deleted_at')
            // P223.03 (TCK-2173) — une réservation supprimée, comme un bail supprimé (`leaseBase`).
            ->whereNull('b.deleted_at')
            // TCK-3042 — le voyageur de la réservation (`customer_id` peut être nul : jointure externe).
            ->leftJoin('agencies as ag', 'ag.id', '=', 'b.agency_id')
            ->leftJoin('properties as pr', 'pr.id', '=', 'b.property_id')
            ->leftJoin('customers as cu', 'cu.id', '=', 'b.customer_id')
            ->selectRaw("'booking_payment' AS type, ? AS reason, bp.id, bp.reference_number, bp.status, {$this->provider('bp')} AS provider, {$amount} AS amount, bp.currency, b.agency_id, {$eventAt} AS event_at, NULL::date AS due_date, {$this->named()}", [$kind]);
    }

    private function invoiceBase(string $kind, string $eventAt, string $amount): Builder
    {
        return DB::table('invoices as i')
            ->whereNull('i.deleted_at')
            ->leftJoin('agencies as ag', 'ag.id', '=', 'i.agency_id')
            ->leftJoin('leases as il', fn ($join) => $join->on('il.id', '=', 'i.invoiceable_id')->where('i.invoiceable_type', Lease::class))
            ->leftJoin('bookings as ib', fn ($join) => $join->on('ib.id', '=', 'i.invoiceable_id')->where('i.invoiceable_type', Booking::class))
            ->leftJoin('properties as pr', 'pr.id', '=', DB::raw('COALESCE(il.property_id, ib.property_id)'))
            ->leftJoin('customers as cu', 'cu.id', '=', 'i.customer_id')
            ->selectRaw("'invoice' AS type, ? AS reason, i.id, i.reference_number, i.status, {$this->provider('i')} AS provider, {$amount} AS amount, i.currency, i.agency_id, {$eventAt} AS event_at, NULL::date AS due_date, {$this->named()}", [$kind]);
    }

    /** TCK-3042 — les colonnes nommées : agence, bien, et le NOM seul de la contrepartie (ni téléphone ni e-mail). */
    private function named(): string
    {
        return "ag.name AS agency_name, pr.id AS property_id, pr.title AS property_title, NULLIF(TRIM(CONCAT_WS(' ', cu.first_name, cu.last_name)), '') AS counterparty_name";
    }

    /** Le fournisseur : celui du checkout, à défaut celui que dit le moyen de paiement. */
    private function provider(string $alias): string
    {
        return "COALESCE({$alias}.metadata->'gateway'->>'provider', CASE {$alias}.payment_method"
            ." WHEN 'wave' THEN 'wave' WHEN 'orange_money' THEN 'orange_money' WHEN 'card' THEN 'lemon_squeezy' END)";
    }
}
