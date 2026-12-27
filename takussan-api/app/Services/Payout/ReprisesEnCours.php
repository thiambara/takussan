<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * P346.04 (TCK-4012 ; ADR-0039, amendement du 2026-10-24, point 2.9) — les reprises qu'un bailleur doit encore à
 * l'agence, et leur solde à la main : la somme qu'il a rendue hors reversement, ou que l'agence abandonne.
 *
 * L'appelant a jugé `PayoutPolicy::create` ; l'agence est celle du profil actif.
 */
final class ReprisesEnCours
{
    public function __construct(private readonly PayoutClawbacks $clawbacks) {}

    /** De la plus ancienne à la plus récente, l'ordre dans lequel un reversement les impute. */
    public function liste(User $lecteur, int $parPage): LengthAwarePaginator
    {
        $table = PayoutClawbacks::TABLE;
        $page = DB::table($table)
            ->leftJoin('lease_payments', fn ($j) => $j->on('lease_payments.id', '=', "{$table}.refunded_payment_id")->where("{$table}.refunded_payment_type", LeasePayment::class))
            ->leftJoin('invoices', fn ($j) => $j->on('invoices.id', '=', "{$table}.refunded_payment_id")->where("{$table}.refunded_payment_type", Invoice::class))
            ->leftJoin('leases', 'leases.id', '=', DB::raw('COALESCE(lease_payments.lease_id, invoices.invoiceable_id)'))
            ->leftJoin('booking_payments', fn ($j) => $j->on('booking_payments.id', '=', "{$table}.refunded_payment_id")->where("{$table}.refunded_payment_type", BookingPayment::class))
            ->leftJoin('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->leftJoin('properties', 'properties.id', '=', DB::raw('COALESCE(leases.property_id, bookings.property_id)'))
            ->where("{$table}.agency_id", $lecteur->staffAgencyId())
            ->whereNull("{$table}.settled_at")
            ->where("{$table}.amount", '>', $this->clawbacks->heldImputations(PayoutStatus::holdingItems())
                ->whereColumn(PayoutClawbacks::IMPUTATIONS.'.payout_clawback_id', "{$table}.id")
                ->selectRaw('COALESCE(SUM('.PayoutClawbacks::IMPUTATIONS.'.amount), 0)'))
            ->orderBy("{$table}.refunded_at")
            ->orderBy("{$table}.id")
            ->select([
                "{$table}.id", "{$table}.landlord_id", "{$table}.part", "{$table}.source_payout_id", "{$table}.amount",
                "{$table}.currency", "{$table}.refunded_at",
                'leases.reference_number as lease_reference', 'bookings.reference_number as booking_reference', 'properties.title as property_title',
            ])
            ->paginate($parPage);

        $rows = collect($page->items());
        $remaining = $this->clawbacks->remaining($rows);
        $held = $this->held($rows->pluck('id'));
        $names = $this->names((int) $lecteur->staffAgencyId(), $rows->pluck('landlord_id')->unique());

        return $page->through(function (object $row) use ($remaining, $held, $names, $lecteur): object {
            $row->remaining = $remaining[(int) $row->id];
            $row->held_by_payout = $held->contains((int) $row->id);
            $row->landlord_name = $names[(int) $row->landlord_id] ?? null;
            $row->can_settle = ! $row->held_by_payout && (int) $row->landlord_id !== (int) $lecteur->id;

            return $row;
        });
    }

    /**
     * Fige le reste dû. L'agence se verrouille AVANT la reprise, comme la création d'un reversement : le journal, écrit
     * ensuite, touche la ligne de l'agence.
     */
    public function solder(User $acteur, int $id, string $note): object
    {
        return DB::transaction(function () use ($acteur, $id, $note): object {
            $agencyId = (int) $acteur->staffAgencyId();
            Agency::query()->whereKey($agencyId)->lockForUpdate()->firstOrFail(['id']);
            $row = DB::table(PayoutClawbacks::TABLE)->where('id', $id)->where('agency_id', $agencyId)->lockForUpdate()->first();
            abort_if($row === null, 404);
            // Comme tout geste d'un reversement : jamais le bénéficiaire (`PayoutPolicy::update`).
            abort_if((int) $row->landlord_id === (int) $acteur->id, 403);

            abort_code_if($this->held(collect([$id]))->isNotEmpty(), 422, 'payout.clawback_held');
            $due = $row->settled_at === null ? $this->clawbacks->remaining(collect([$row]))[$id] : 0.0;
            abort_code_if($due <= 0, 422, 'payout.clawback_not_due');

            $settled = ['settled_amount' => $due, 'settled_at' => now(), 'settled_by_id' => $acteur->id, 'settlement_note' => $note, 'updated_at' => now()];
            DB::table(PayoutClawbacks::TABLE)->where('id', $id)->update($settled);

            activity('Payout')
                ->causedBy($acteur)
                // Une commission reprise n'a pas de reversement d'origine : le journal suit sa pièce.
                ->performedOn($row->source_payout_id !== null
                    ? Payout::query()->findOrFail($row->source_payout_id)
                    : $row->refunded_payment_type::query()->findOrFail($row->refunded_payment_id))
                ->withProperties([
                    'agency_id' => $agencyId, 'payout_clawback_id' => $id, 'landlord_id' => (int) $row->landlord_id,
                    'amount' => $due, 'currency' => $row->currency, 'note' => $note,
                ])
                ->event('payout_clawback_settled')
                ->log('payout_clawback_settled');

            return (object) (['id' => $id] + $settled);
        });
    }

    /**
     * Les reprises qu'un reversement pas encore versé impute : son annulation les rouvrirait.
     *
     * @param  Collection<int, int>  $ids
     * @return Collection<int, int>
     */
    private function held(Collection $ids): Collection
    {
        $unfinished = array_values(array_filter(PayoutStatus::holdingItems(), fn (PayoutStatus $s): bool => $s !== PayoutStatus::Completed));

        return $this->clawbacks->heldImputations($unfinished)
            ->whereIn(PayoutClawbacks::IMPUTATIONS.'.payout_clawback_id', $ids)
            ->distinct()
            ->pluck(PayoutClawbacks::IMPUTATIONS.'.payout_clawback_id')
            ->map(fn ($id): int => (int) $id);
    }

    /**
     * La raison sociale d'un bailleur société, sinon son nom, sinon son adresse.
     *
     * @param  Collection<int, int>  $landlordIds
     * @return array<int, string|null>
     */
    private function names(int $agencyId, Collection $landlordIds): array
    {
        $companies = OwnerProfile::query()->where('agency_id', $agencyId)->whereIn('user_id', $landlordIds)->get()
            ->mapWithKeys(fn (OwnerProfile $p): array => [(int) $p->user_id => $p->companyName()]);

        return User::withTrashed()->whereKey($landlordIds)->get()
            ->mapWithKeys(fn (User $u): array => [(int) $u->id => ($companies[(int) $u->id] ?? null) ?: (trim($u->full_name) ?: $u->email)])
            ->all();
    }
}
