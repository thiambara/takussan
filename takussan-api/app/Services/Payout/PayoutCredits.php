<?php

namespace App\Services\Payout;

use App\Models\BookingPayment;
use App\Models\Enums\Currency;
use App\Models\LeasePayment;
use App\Models\Payout;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * P351.01 et P351.03 (TCK-4051 ; ADR-0159, points 3 et 5) — ce que l'agence doit au bailleur hors d'une pièce encaissée :
 * une commission déjà retenue dont l'encaissement est annulé, ou ce qu'elle a gardé d'un acompte qu'il a rendu lui-même.
 *
 * Le pendant des reprises ({@see PayoutClawbacks}), dans l'autre sens : la somme entière part au reversement suivant, sur
 * une ligne à elle, et un reversement `cancelled` ou `failed` la rend.
 */
final class PayoutCredits
{
    public const TABLE = 'payout_credits';

    /** L'acompte entier, que l'agence n'avait pas reversé. */
    public const PART_BOOKING_REFUND = 'booking_refund';

    /** Sa commission seule. */
    public const PART_COMMISSION = 'commission';

    public function record(LeasePayment|BookingPayment $payment, int $agencyId, int $landlordId, string $part, float $amount, Currency $currency, CarbonInterface $at, ?int $clawbackId = null): void
    {
        $amount = Currency::roundAmount($amount, $currency);
        if ($amount <= 0) {
            return;
        }

        DB::table(self::TABLE)->insert([
            'agency_id' => $agencyId,
            'landlord_id' => $landlordId,
            'payment_type' => $payment::class,
            'payment_id' => $payment->getKey(),
            'part' => $part,
            'payout_clawback_id' => $clawbackId,
            'amount' => $amount,
            'currency' => $currency->value,
            'credited_at' => $at,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * Ce qu'aucun reversement ne porte encore, dans la devise de l'agence : un reversement n'en a pas d'autre.
     *
     * @return Collection<int, object>
     */
    public function outstanding(int $agencyId, int $landlordId, bool $lock = false): Collection
    {
        return DB::table(self::TABLE)
            ->where('agency_id', $agencyId)
            ->where('landlord_id', $landlordId)
            ->whereNull('payout_id')
            ->where('currency', PayoutClawbacks::agencyCurrencyCode($agencyId))
            ->orderBy('credited_at')
            ->orderBy('id')
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->get();
    }

    /** @param  Collection<int, object>  $credits */
    public function attach(Payout $payout, Collection $credits): void
    {
        DB::table(self::TABLE)->whereIn('id', $credits->pluck('id'))->update(['payout_id' => $payout->id, 'updated_at' => now()]);
    }

    public function release(Payout $payout): void
    {
        DB::table(self::TABLE)->where('payout_id', $payout->id)->update(['payout_id' => null, 'updated_at' => now()]);
    }

    /**
     * Les sommes dues, datées de la période : elles s'ajoutent au net du relevé, comme une reprise s'en retranche.
     *
     * @param  list<int>  $landlordIds
     * @return Collection<int, object>
     */
    public function datedIn(int $agencyId, array $landlordIds, CarbonInterface $from, CarbonInterface $to): Collection
    {
        return DB::table(self::TABLE)
            ->where('agency_id', $agencyId)
            ->whereIn('landlord_id', $landlordIds)
            ->whereBetween('credited_at', [$from->copy()->startOfDay(), $to->copy()->endOfDay()])
            ->orderBy('credited_at')
            ->orderBy('id')
            ->get();
    }

    /**
     * @param  Collection<int, object>  $credits
     * @return list<array<string, mixed>>
     */
    public static function lignes(Collection $credits): array
    {
        if ($credits->isEmpty()) {
            return [];
        }
        $references = [
            LeasePayment::class => DB::table('lease_payments')->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
                ->whereIn('lease_payments.id', $credits->where('payment_type', LeasePayment::class)->pluck('payment_id'))
                ->pluck('leases.reference_number', 'lease_payments.id'),
            BookingPayment::class => DB::table('booking_payments')->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
                ->whereIn('booking_payments.id', $credits->where('payment_type', BookingPayment::class)->pluck('payment_id'))
                ->pluck('bookings.reference_number', 'booking_payments.id'),
        ];

        return $credits->map(fn (object $c): array => [
            'id' => (int) $c->id,
            'part' => $c->part,
            'reference_number' => $references[$c->payment_type][$c->payment_id] ?? null,
            'credited_at' => now()->parse($c->credited_at)->toIso8601String(),
            'amount' => (float) $c->amount,
            'currency' => $c->currency,
        ])->values()->all();
    }
}
