<?php

namespace App\Services\Payout;

use App\Models\Booking;
use App\Models\Lease;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-2015 (P175.03), extrait par TCK-2753 (ADR-0108 § 3) — les pièces reversables qu'une agence
 * détient pour un bénéficiaire et qu'aucun reversement ne porte encore : celles que
 * {@see PayoutCalculator} rendrait à la préparation d'un reversement, sans période (loyers et acomptes
 * éligibles, hors acomptes retenus pour remboursement ; indemnités de départ et retenues de caution, P355.01).
 *
 * Elles ne comptent que si le compte est bénéficiaire d'un reversement dans l'agence
 * ({@see BeneficiaireDuReversement}) : l'agent suspendu ou retiré qui a saisi un bien loué n'est plus
 * un créancier de l'agence, le bailleur de tout statut le reste (TCK-997, P232.05, P232.07).
 *
 * Deux lecteurs, une seule règle : l'effacement d'un compte (`AccountDeletionService`, les agences
 * qui lui doivent un reversement, et les tiers à qui doit l'agence qu'il ferme) et le départ d'un bailleur (`OwnerDeparture`, `unpaid_out_pieces`).
 */
final class PiecesNonReversees
{
    public function __construct(
        private readonly PayoutCalculator $calculator,
        private readonly PayoutCredits $credits,
    ) {}

    /**
     * Le nombre de pièces reversables non portées ; 0 hors bénéficiaire. `$commeBailleur` (TCK-3982, le départ d'un
     * bailleur) : sans celles d'un bien gardé par l'agence, qui ne lui sont pas dues comme bailleur.
     */
    public function compte(User $beneficiaire, int $agencyId, bool $commeBailleur = false): int
    {
        if (! BeneficiaireDuReversement::est($beneficiaire, $agencyId)) {
            return 0;
        }

        // `reorder()` : PostgreSQL refuse un `ORDER BY` de colonne à côté d'un agrégat.
        return $this->calculator->leasePayments($agencyId, (int) $beneficiaire->id)
            ->when($commeBailleur, fn (Builder $q) => $q->where('leases.held_by_agency', false))->reorder()->count()
            + $this->calculator->bookingPayments($agencyId, (int) $beneficiaire->id)
                ->when($commeBailleur, fn (Builder $q) => $q->where('properties.held_by_agency', false))->reorder()->count()
            + $this->calculator->leaseInvoices($agencyId, (int) $beneficiaire->id)
                ->when($commeBailleur, fn (Builder $q) => $q->where('leases.held_by_agency', false))->reorder()->count()
            // P351.03 (ADR-0159, point 5) — ce que l'agence lui doit hors d'une pièce.
            + $this->credits->outstanding($agencyId, (int) $beneficiaire->id)->count();
    }

    /** Au moins une pièce ({@see self::compte()}), sans les compter. */
    public function existe(User $beneficiaire, int $agencyId): bool
    {
        return BeneficiaireDuReversement::est($beneficiaire, $agencyId)
            && ($this->calculator->leasePayments($agencyId, (int) $beneficiaire->id)->exists()
                || $this->calculator->bookingPayments($agencyId, (int) $beneficiaire->id)->exists()
                || $this->calculator->leaseInvoices($agencyId, (int) $beneficiaire->id)->exists()
                || $this->credits->outstanding($agencyId, (int) $beneficiaire->id)->isNotEmpty());
    }

    /**
     * TCK-3728 (P318.02) — les tiers à qui l'agence doit au moins une pièce : bailleurs des baux et titulaires des biens
     * séjournés, hors `$sauf`, qui y sont bénéficiaires d'un reversement.
     *
     * @return Collection<int, User>
     */
    public function creanciers(int $agencyId, int $sauf): Collection
    {
        $titulaires = Lease::query()->where('agency_id', $agencyId)->distinct()->pluck('landlord_id')
            ->merge(Booking::query()->join('properties', 'properties.id', '=', 'bookings.property_id')
                ->where('bookings.agency_id', $agencyId)->distinct()->pluck('properties.user_id'))
            ->merge(DB::table(PayoutCredits::TABLE)->where('agency_id', $agencyId)->whereNull('payout_id')->distinct()->pluck('landlord_id'))
            ->filter()->map(fn ($id): int => (int) $id)->unique()->reject(fn (int $id): bool => $id === $sauf)->values()->all();
        if ($titulaires === []) {
            return collect();
        }

        $dus = $this->calculator->leasePayments($agencyId, $titulaires)->reorder()->select('leases.landlord_id')->distinct()->toBase()->pluck('landlord_id')
            ->merge($this->calculator->bookingPayments($agencyId, $titulaires)->reorder()->select('properties.user_id')->distinct()->toBase()->pluck('user_id'))
            ->merge($this->calculator->leaseInvoices($agencyId, $titulaires)->reorder()->select('leases.landlord_id')->distinct()->toBase()->pluck('landlord_id'))
            ->merge(DB::table(PayoutCredits::TABLE)->where('agency_id', $agencyId)->whereNull('payout_id')->pluck('landlord_id'));

        return User::query()->whereIn('id', $dus->unique())->orderBy('id')->get()
            ->filter(fn (User $tiers): bool => BeneficiaireDuReversement::est($tiers, $agencyId))
            ->values();
    }
}
