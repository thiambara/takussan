<?php

namespace App\Services\Payments;

use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\LeasePayment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * ADR-0048, amendement du 2026-12-26 — les pièces qui portent un doublon à rendre : ceux qu'une agence a encaissés, qui retiennent
 * l'effacement qui la fermerait, et ceux dus à une personne, quel que soit l'encaisseur, qui lui sont annoncés.
 */
final class DoublonsNonRendus
{
    /** @return Collection<int, LeasePayment|BookingPayment|Invoice> */
    public static function encaissesParLAgence(int $agence): Collection
    {
        return self::lire(static fn (Builder $q, string $classe): Builder => match ($classe) {
            Invoice::class => $q->where('agency_id', $agence),
            LeasePayment::class => $q->whereHas('lease', fn (Builder $bail) => $bail->withTrashed()->where('agency_id', $agence)),
            default => $q->whereHas('booking', fn (Builder $sejour) => $sejour->withTrashed()->where('agency_id', $agence)),
        }, false);
    }

    /**
     * @param  list<int>  $clients
     * @return Collection<int, LeasePayment|BookingPayment|Invoice>
     */
    public static function dusA(array $clients): Collection
    {
        return $clients === [] ? collect() : self::lire(static fn (Builder $q, string $classe): Builder => $q
            ->whereIn($classe === Invoice::class ? 'customer_id' : 'payer_id', $clients), null);
    }

    public static function payeur(LeasePayment|BookingPayment|Invoice $piece): ?Customer
    {
        return $piece instanceof Invoice ? $piece->customer : $piece->payer;
    }

    /**
     * @param  \Closure(Builder, class-string): Builder  $portee
     * @return Collection<int, LeasePayment|BookingPayment|Invoice>
     */
    private static function lire(\Closure $portee, ?bool $parLaPlateforme): Collection
    {
        return collect([LeasePayment::class, BookingPayment::class, Invoice::class])
            ->flatMap(static fn (string $classe): Collection => $portee($classe::query(), $classe)
                ->whereNotNull('metadata->gateway_duplicate_payment')
                ->with($classe === Invoice::class ? ['customer', 'invoiceable'] : ['payer', $classe === LeasePayment::class ? 'lease' : 'booking'])
                ->orderBy('id')
                ->get()
                ->filter(static fn ($piece): bool => DuplicatePayments::anyRefundPending($piece->metadata, $parLaPlateforme))
                ->values()
                ->toBase())
            ->values();
    }
}
