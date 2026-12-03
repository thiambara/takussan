<?php

namespace App\Services\Admin;

use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentProvider;
use App\Models\IntegrationWebhookLog;
use App\Models\LeasePayment;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-602 — la supervision des paiements par la console : ce qui a échoué, ce qui est en retard, et
 * les webhooks qui n'ont rien apparié. **Une seule définition de « en échec »**, lue par la liste
 * ET par les compteurs :
 *
 * - `lease_payments` : `metadata.gateway.last_failed_at` posé DANS la période, quel que soit le
 *   statut courant — et JAMAIS `status = failed`, qu'une échéance n'écrit plus depuis TCK-593. Une
 *   ligne rouverte par la migration de 593 (`reopened_from_failed_at`, sans `last_failed_at`) ne
 *   compte pas. Le fournisseur est `metadata.gateway.provider`.
 * - `booking_payments` : `status = failed`, mis à jour dans la période.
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
 */
class PaymentSupervisionService
{
    public const STATUS_FAILED = 'failed';

    public const STATUS_LATE = 'late';

    public const STATUS_REFUND_DUE = 'refund_due';

    /** Les fenêtres des compteurs, en jours. */
    public const SUMMARY_WINDOWS = [7, 30];

    /**
     * @param  array{status?: ?string, provider?: ?string, agency_id?: ?int}  $filters
     */
    public function list(array $filters, CarbonInterface $from, CarbonInterface $to, int $perPage): LengthAwarePaginator
    {
        $status = $filters['status'] ?? null;
        $parts = [];
        if ($status === null || $status === self::STATUS_FAILED) {
            $parts[] = $this->failedLeasePayments($from, $to);
            $parts[] = $this->failedBookingPayments($from, $to);
        }
        if ($status === null || $status === self::STATUS_LATE) {
            $parts[] = $this->lateLeasePayments($from, $to);
        }
        if ($status === null || $status === self::STATUS_REFUND_DUE) {
            $parts[] = $this->dueDepositRefunds($from, $to);
        }

        $union = array_shift($parts);
        foreach ($parts as $part) {
            $union->unionAll($part);
        }

        $query = DB::query()->fromSub($union, 'p');
        if (! empty($filters['provider'])) {
            $query->where('p.provider', $filters['provider']);
        }
        if (! empty($filters['agency_id'])) {
            $query->where('p.agency_id', (int) $filters['agency_id']);
        }

        return $query->orderByDesc('p.event_at')->orderByDesc('p.id')->paginate($perPage);
    }

    /**
     * Par fenêtre (7 et 30 jours) et par fournisseur : en échec, en retard, webhooks non appariés.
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

            foreach ([
                'failed' => [$this->failedLeasePayments($from, $now), $this->failedBookingPayments($from, $now)],
                'late' => [$this->lateLeasePayments($from, $now)],
            ] as $metric => $queries) {
                foreach ($queries as $q) {
                    foreach (DB::query()->fromSub($q, 'p')->whereNotNull('p.provider')->groupBy('p.provider')->selectRaw('p.provider, COUNT(*) AS n')->get() as $row) {
                        $byProvider[$row->provider] ??= ['failed' => 0, 'late' => 0, 'unmatched' => 0];
                        $byProvider[$row->provider][$metric] += (int) $row->n;
                    }
                }
            }

            $unmatched = IntegrationWebhookLog::query()
                ->where('channel', IntegrationWebhookLog::CHANNEL_PAYMENT)
                ->where('status', IntegrationWebhookLog::STATUS_PROCESSED)
                ->where('matched_count', 0)
                ->where('created_at', '>=', $from)
                ->groupBy('provider')
                ->selectRaw('provider, COUNT(*) AS n')
                ->get();
            foreach ($unmatched as $row) {
                $byProvider[$row->provider] ??= ['failed' => 0, 'late' => 0, 'unmatched' => 0];
                $byProvider[$row->provider]['unmatched'] += (int) $row->n;
            }

            $summary["last_{$days}_days"] = $byProvider;
        }

        return $summary;
    }

    /**
     * TCK-3038 — la file « Paiements en échec » de l'accueil de la console : le nombre, le plus ancien et le montant
     * des paiements en échec de la fenêtre, par LA définition de la liste ({@see self::list()}, `status=failed`).
     *
     * @return array{count: int, oldest_at: ?string, amount: ?string}
     */
    public function failedQueue(CarbonInterface $from, CarbonInterface $to): array
    {
        $union = $this->failedLeasePayments($from, $to)->unionAll($this->failedBookingPayments($from, $to));
        $row = DB::query()->fromSub($union, 'p')
            ->selectRaw('COUNT(*) AS n, MIN(p.event_at) AS oldest_at, SUM(p.amount) AS amount')
            ->first();

        return [
            'count' => (int) ($row->n ?? 0),
            'oldest_at' => $row->oldest_at ?? null,
            'amount' => $row->amount !== null ? (string) $row->amount : null,
        ];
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
        return $this->bookingBase(self::STATUS_FAILED)
            ->where('bp.status', 'failed')
            ->whereBetween('bp.updated_at', [$from, $to]);
    }

    private function leaseBase(string $kind, string $eventAt): Builder
    {
        return DB::table('lease_payments as lp')
            ->join('leases as l', 'l.id', '=', 'lp.lease_id')
            ->whereNull('lp.deleted_at')
            ->whereNull('l.deleted_at')
            ->selectRaw("'lease_payment' AS type, ? AS reason, lp.id, lp.reference_number, lp.status, {$this->provider('lp')} AS provider, lp.amount, lp.currency, l.agency_id, {$eventAt} AS event_at, lp.due_date", [$kind]);
    }

    private function bookingBase(string $kind): Builder
    {
        return DB::table('booking_payments as bp')
            ->join('bookings as b', 'b.id', '=', 'bp.booking_id')
            ->whereNull('bp.deleted_at')
            // P223.03 (TCK-2173) — une réservation supprimée, comme un bail supprimé (`leaseBase`).
            ->whereNull('b.deleted_at')
            ->selectRaw("'booking_payment' AS type, ? AS reason, bp.id, bp.reference_number, bp.status, {$this->provider('bp')} AS provider, bp.amount, bp.currency, b.agency_id, bp.updated_at::timestamptz AS event_at, NULL::date AS due_date", [$kind]);
    }

    /** Le fournisseur : celui du checkout, à défaut celui que dit le moyen de paiement. */
    private function provider(string $alias): string
    {
        return "COALESCE({$alias}.metadata->'gateway'->>'provider', CASE {$alias}.payment_method"
            ." WHEN 'wave' THEN 'wave' WHEN 'orange_money' THEN 'orange_money' WHEN 'card' THEN 'lemon_squeezy' END)";
    }
}
