<?php

namespace App\Services\Payout;

use App\Events\Payments\PayoutClawbackRecorded;
use App\Models\BookingPayment;
use App\Models\Enums\Currency;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\Payout;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-2151 (P205.01, P177.01, P205.03 ; ADR-0039, amendement du 2026-10-24, points 2 à 4) — la
 * reprise au bailleur.
 *
 * Un remboursement d'une pièce portée par un reversement au bailleur `completed` crée une reprise au
 * net de commission (`R − arrondi(R × taux / 100)`, au taux de la copie du pivot, TCK-2017), datée
 * du remboursement. Elle s'impute au reversement suivant du même bailleur dans la même agence, à
 * hauteur de son net avant reprise, et le reliquat passe au suivant. Un reversement `cancelled` ou
 * `failed` rend ses imputations (`release()`).
 *
 * Pas de reprise pour une pièce jamais reversée (la préparation la compte déjà à `montant −
 * refund_amount`), ni pour un reversement pas encore `completed` (TCK-1158 le bloque), ni pour un
 * pivot sans copie (antérieur à TCK-2017 : il se lit au jour, la reprise compterait le remboursement
 * deux fois).
 *
 * Les tables se lisent par le constructeur de requêtes : un modèle de premier niveau neuf demande sa
 * place dans `docs/models-spec.md` (`check-models-spec.mjs`), que le ticket ne touche pas.
 */
final class PayoutClawbacks
{
    public const TABLE = 'payout_clawbacks';

    public const IMPUTATIONS = 'payout_clawback_imputations';

    /** La part reprise : la pièce, ou la pénalité de retard (ADR-0039, amendement du 2026-10-24). */
    public const PART_PAYMENT = 'payment';

    public const PART_LATE_FEE = 'late_fee';

    /**
     * À appeler DANS la transaction qui écrit le remboursement, après la ligne de la pièce : le
     * reversement porteur se relit sous verrou. `markProcessed` relit les pièces sous le verrou du
     * même reversement : un remboursement concurrent donne soit le refus `payout.items_changed`, soit
     * une reprise.
     *
     * @return bool une reprise est née
     */
    public function recordRefund(LeasePayment|BookingPayment $payment, float $refundedPart, CarbonInterface $at, bool $rembourse = true): bool
    {
        if ($refundedPart <= 0) {
            return false;
        }

        [$pivot, $column] = $payment instanceof LeasePayment
            ? ['payout_lease_payment', 'lease_payment_id']
            : ['payout_booking_payment', 'booking_payment_id'];

        $line = DB::table($pivot)
            ->join('payouts', 'payouts.id', '=', "{$pivot}.payout_id")
            ->where("{$pivot}.{$column}", $payment->getKey())
            ->where('payouts.payee_role', PayeeRole::Landlord->value)
            ->whereNotNull("{$pivot}.amount")
            ->whereNotNull("{$pivot}.commission_rate")
            ->select(["{$pivot}.payout_id", "{$pivot}.amount", "{$pivot}.commission_rate"])
            ->first();
        if ($line === null) {
            return false;
        }

        /** @var Payout|null $payout */
        $payout = Payout::query()->whereKey($line->payout_id)->lockForUpdate()->first();
        if ($payout === null || $payout->status !== PayoutStatus::Completed) {
            return false;
        }

        // La base de la reprise ne dépasse pas ce que le reversement a pris de la pièce, moins ce
        // qu'une reprise précédente en a déjà repris.
        // TCK-2793 — la part `payment` seulement : la reprise d'une pénalité payée seule, portée par
        // le même reversement, ne retranche rien de ce que le loyer peut encore reprendre.
        $already = (float) DB::table(self::TABLE)
            ->where('source_payout_id', $payout->id)
            ->where('refunded_payment_type', $payment::class)
            ->where('refunded_payment_id', $payment->getKey())
            ->where('part', self::PART_PAYMENT)
            ->sum('refund_amount');
        $currency = $payout->currency instanceof Currency ? $payout->currency : Currency::default();
        $base = Currency::roundAmount(min($refundedPart, max(0.0, (float) $line->amount - $already)), $currency);
        if ($base <= 0) {
            return false;
        }

        $this->write($payout, $payment, self::PART_PAYMENT, $base, (float) $line->commission_rate, $currency, $at, $rembourse);

        return true;
    }

    /**
     * TCK-2793 (ADR-0039, amendement du 2026-11-14, point 6) — la reprise du remboursement d'une
     * pénalité payée SEULE : sa base et son taux sont la copie que le reversement au bailleur a
     * figée (`late_fee_payout_amount`, `late_fee_payout_commission_rate`, point 6 de l'amendement du
     * 2026-10-24), et non le pivot du loyer. Rien si la pénalité n'a pas été reversée, si son
     * reversement n'est pas `completed`, ou sans copie.
     *
     * @return bool une reprise est née
     */
    public function recordLateFeeRefund(LeasePayment $payment, float $refundedPart, CarbonInterface $at, bool $rembourse = true): bool
    {
        if ($refundedPart <= 0 || $payment->late_fee_payout_id === null
            || $payment->late_fee_payout_amount === null || $payment->late_fee_payout_commission_rate === null) {
            return false;
        }

        /** @var Payout|null $payout */
        $payout = Payout::query()->whereKey($payment->late_fee_payout_id)->lockForUpdate()->first();
        if ($payout === null || $payout->status !== PayoutStatus::Completed || $payout->payee_role !== PayeeRole::Landlord) {
            return false;
        }

        $already = (float) DB::table(self::TABLE)
            ->where('source_payout_id', $payout->id)
            ->where('refunded_payment_type', $payment::class)
            ->where('refunded_payment_id', $payment->getKey())
            ->where('part', self::PART_LATE_FEE)
            ->sum('refund_amount');
        $currency = $payout->currency instanceof Currency ? $payout->currency : Currency::default();
        $base = Currency::roundAmount(min($refundedPart, max(0.0, (float) $payment->late_fee_payout_amount - $already)), $currency);
        if ($base <= 0) {
            return false;
        }

        $this->write($payout, $payment, self::PART_LATE_FEE, $base, (float) $payment->late_fee_payout_commission_rate, $currency, $at, $rembourse);

        return true;
    }

    /**
     * P351.03 (ADR-0159, point 5) — un acompte, une caution ou une part du prix que le bailleur avait reçu, et que l'agence a
     * rendu au client : la somme entière se reprend, sans reversement d'origine ni commission.
     */
    public function recordInFull(BookingPayment|LeasePayment $payment, int $agencyId, int $landlordId, float $amount, Currency $currency, CarbonInterface $at): void
    {
        $id = DB::table(self::TABLE)->insertGetId([
            'agency_id' => $agencyId, 'landlord_id' => $landlordId,
            'refunded_payment_type' => $payment::class, 'refunded_payment_id' => $payment->getKey(),
            'part' => self::PART_PAYMENT, 'source_payout_id' => null,
            'refund_amount' => $amount, 'commission_rate' => 0, 'commission_amount' => 0, 'amount' => $amount,
            'currency' => $currency->value, 'refunded_at' => $at, 'created_at' => now(), 'updated_at' => now(),
        ]);

        event(new PayoutClawbackRecorded((int) $id));
    }

    /**
     * P355.01 — le fournisseur a remboursé une facture déjà reversée au bailleur : la base et le taux sont la copie de
     * son reversement, comme pour la pénalité.
     */
    public function recordInvoiceRefund(Invoice $invoice, float $refundedPart, CarbonInterface $at): void
    {
        $payout = $refundedPart > 0 && $invoice->landlord_payout_id !== null
            ? Payout::query()->whereKey($invoice->landlord_payout_id)->lockForUpdate()->first()
            : null;
        if ($payout === null || $payout->status !== PayoutStatus::Completed) {
            return;
        }

        $already = (float) DB::table(self::TABLE)
            ->where('source_payout_id', $payout->id)
            ->where('refunded_payment_type', Invoice::class)
            ->where('refunded_payment_id', $invoice->getKey())
            ->sum('refund_amount');
        $currency = $payout->currency instanceof Currency ? $payout->currency : Currency::default();
        $base = Currency::roundAmount(min($refundedPart, max(0.0, (float) $invoice->landlord_payout_amount - $already)), $currency);
        if ($base > 0) {
            $this->write($payout, $invoice, self::PART_PAYMENT, $base, (float) $invoice->landlord_payout_commission_rate, $currency, $at, true);
        }
    }

    /** La reprise, au net de commission, et son avis à l'agence et au bailleur (point 2.8, TCK-4014). */
    private function write(Payout $payout, LeasePayment|BookingPayment|Invoice $payment, string $part, float $base, float $rate, Currency $currency, CarbonInterface $at, bool $rembourse): void
    {
        $commission = Currency::roundAmount($base * $rate / 100, $currency);
        $now = now();

        $id = DB::table(self::TABLE)->insertGetId([
            'agency_id' => $payout->agency_id,
            'landlord_id' => $payout->landlord_id,
            'refunded_payment_type' => $payment::class,
            'refunded_payment_id' => $payment->getKey(),
            'part' => $part,
            'source_payout_id' => $payout->id,
            'refund_amount' => $base,
            'commission_rate' => $rate,
            'commission_amount' => $commission,
            'amount' => Currency::roundAmount($base - $commission, $currency),
            'currency' => $currency->value,
            'refunded_at' => $at,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        // P349 (ADR-0158, point 1) — une saisie annulée n'a rien rendu à personne : l'avis, qui dit « remboursée au payeur », se tait.
        if ($rembourse) {
            event(new PayoutClawbackRecorded((int) $id));
        }
    }

    /**
     * Les reprises encore dues d'un bailleur dans une agence, de la plus ancienne à la plus récente,
     * avec leur reste dû : `amount − imputations des reversements qui gardent leurs pièces −
     * settled_amount`. Une reprise soldée à la main n'est plus imputée.
     *
     * @return Collection<int, object{id: int, remaining: float}>
     */
    public function outstanding(int $agencyId, int $landlordId, bool $lock = false): Collection
    {
        $query = DB::table(self::TABLE)
            ->where('agency_id', $agencyId)
            ->where('landlord_id', $landlordId)
            ->whereNull('settled_at')
            // Une commission reprise peut être dans une autre devise que celle des reversements : elle se solde à la main.
            ->where('currency', self::agencyCurrencyCode($agencyId))
            ->orderBy('refunded_at')
            ->orderBy('id');
        if ($lock) {
            $query->lockForUpdate();
        }
        $rows = $query->get(['id', 'amount']);
        $remaining = $this->remaining($rows);

        return $rows
            ->map(fn (object $row): object => (object) ['id' => (int) $row->id, 'remaining' => $remaining[(int) $row->id]])
            ->filter(fn (object $row): bool => $row->remaining > 0)
            ->values();
    }

    public static function agencyCurrencyCode(int $agencyId): string
    {
        return Currency::tryFrom((string) DB::table('agencies')->where('id', $agencyId)->value('currency'))->value ?? Currency::default()->value;
    }

    /**
     * Le reste dû de chaque reprise non soldée : son montant, moins les imputations des reversements qui gardent leurs
     * pièces.
     *
     * @param  Collection<int, object{id: int, amount: numeric-string}>  $rows
     * @return array<int, float>
     */
    public function remaining(Collection $rows): array
    {
        if ($rows->isEmpty()) {
            return [];
        }

        $imputed = $this->heldImputations(PayoutStatus::holdingItems())
            ->whereIn(self::IMPUTATIONS.'.payout_clawback_id', $rows->pluck('id'))
            ->groupBy(self::IMPUTATIONS.'.payout_clawback_id')
            ->selectRaw(self::IMPUTATIONS.'.payout_clawback_id AS id, SUM('.self::IMPUTATIONS.'.amount) AS total')
            ->pluck('total', 'id');

        return $rows->mapWithKeys(fn (object $row): array => [
            (int) $row->id => round((float) $row->amount - (float) ($imputed[$row->id] ?? 0), 2),
        ])->all();
    }

    /**
     * Les imputations des reversements de ces statuts.
     *
     * @param  list<PayoutStatus>  $statuses
     */
    public function heldImputations(array $statuses): Builder
    {
        return DB::table(self::IMPUTATIONS)
            ->join('payouts', 'payouts.id', '=', self::IMPUTATIONS.'.payout_id')
            ->whereIn('payouts.status', array_map(fn (PayoutStatus $s) => $s->value, $statuses));
    }

    /**
     * Ce qu'un reversement neuf impute, à hauteur de son net avant reprise.
     *
     * @param  Collection<int, object{id: int, remaining: float}>  $outstanding
     * @return array{0: array<int, float>, 1: float} imputations par reprise, total imputé
     */
    public function plan(Collection $outstanding, float $netBeforeClawback): array
    {
        $left = max(0.0, $netBeforeClawback);
        $plan = [];
        foreach ($outstanding as $row) {
            if ($left <= 0) {
                break;
            }
            $take = min($row->remaining, $left);
            $plan[$row->id] = $take;
            $left = round($left - $take, 2);
        }

        return [$plan, round(array_sum($plan), 2)];
    }

    /**
     * P281.01 (TCK-3473) — LE net d'un reversement après reprise, écrit une fois : la préparation l'annonce, la
     * création l'enregistre.
     *
     * @param  Collection<int, object{id: int, remaining: float}>  $outstanding
     * @return array{imputations: array<int, float>, clawback: float, net: float}
     */
    public function applyTo(Collection $outstanding, float $netBeforeClawback, Currency|string $currency): array
    {
        [$imputations, $clawback] = $this->plan($outstanding, $netBeforeClawback);

        return [
            'imputations' => $imputations,
            'clawback' => $clawback,
            'net' => Currency::roundAmount($netBeforeClawback - $clawback, $currency),
        ];
    }

    /** @param  array<int, float>  $plan */
    public function impute(Payout $payout, array $plan): void
    {
        $now = now();
        foreach ($plan as $clawbackId => $amount) {
            DB::table(self::IMPUTATIONS)->insert([
                'payout_id' => $payout->id,
                'payout_clawback_id' => $clawbackId,
                'amount' => $amount,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    /**
     * TCK-2153 (P205.02) — le reversement au bailleur `completed` qui porte un acompte, s'il en est
     * un : son remboursement créera une reprise. Lu par `BookingPaymentResource` et la tâche
     * « remboursement à traiter ».
     */
    public function paidOutPayout(int $bookingPaymentId): ?Payout
    {
        return Payout::query()
            ->whereIn('id', fn ($q) => $q->select('payout_id')->from('payout_booking_payment')->where('booking_payment_id', $bookingPaymentId))
            ->where('status', PayoutStatus::Completed->value)
            ->where('payee_role', PayeeRole::Landlord->value)
            ->first();
    }

    /** Un reversement `cancelled` ou `failed` rend ses reprises (point 2.7). */
    public function release(Payout $payout): void
    {
        DB::table(self::IMPUTATIONS)->where('payout_id', $payout->id)->delete();
    }

    /**
     * Les reprises d'un périmètre datées de la période (`refunded_at`) : le versé négatif du relevé
     * et de l'accueil (point 4).
     *
     * @return Collection<int, object>
     */
    public function datedIn(string $column, int|array $id, CarbonInterface $from, CarbonInterface $to, ?int $agencyId = null, bool $horsGardees = false): Collection
    {
        // TCK-2640 — plusieurs périmètres d'un coup : la liste des bailleurs d'une agence.
        return DB::table(self::TABLE)
            ->when(is_array($id), fn ($q) => $q->whereIn($column, $id), fn ($q) => $q->where($column, $id))
            ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
            // TCK-3982 — le relevé d'un bailleur ne lit pas les reprises d'un bien gardé par l'agence.
            ->when($horsGardees, fn ($q) => PiecesGardees::horsReprisesGardees($q))
            ->whereBetween('refunded_at', [$from->copy()->startOfDay(), $to->copy()->endOfDay()])
            ->orderBy('refunded_at')
            ->orderBy('id')
            ->get();
    }
}
