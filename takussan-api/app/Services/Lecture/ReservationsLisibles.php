<?php

namespace App\Services\Lecture;

use App\Models\Booking;
use App\Models\Property;
use App\Models\User;
use App\Policies\BasePolicy;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3006 (ADR-0138) — qui peut lire une réservation, pour la liste (`GET /api/bookings` et ses
 * compteurs, `GET /api/bookings/counts`) et pour la fiche (`BookingPolicy::view`). Deux faces côte à
 * côte ; `tests/Feature/Lecture/ListeEtFicheParityTest.php` les tient ensemble.
 *
 * Le super-admin lit tout. Sinon :
 *  1. le créateur, tant que la réservation est hors agence ou qu'il est encore membre de son agence
 *     (P218.03, TCK-2196) — le client du tunnel public garde la sienne par la branche 3 ;
 *  2. le bailleur du bien, de tout statut ({@see BailleurDuBien}, TCK-1930 : plus l'agent qui l'a
 *     saisi, jugé au titre du personnel), bien supprimé compris (TCK-3243, ADR-0138 amendé) ;
 *  3. le client rattaché (le compte de la fiche `customer_id`) ;
 *  4. le personnel de l'agence de la réservation, celle de son profil actif (TCK-587).
 */
final class ReservationsLisibles
{
    /**
     * @param  Builder<Booking>  $query
     * @return Builder<Booking>
     */
    public static function restreindre(Builder $query, User $user): Builder
    {
        if ($user->agitEnConsole()) {
            return $query;
        }

        $memberAgencyIds = app(MembershipCapabilityResolver::class)->memberAgencyIds($user);
        $staffAgencyId = $user->staffAgencyId();
        $agence = $query->qualifyColumn('agency_id');

        return $query->where(function (Builder $q) use ($user, $memberAgencyIds, $staffAgencyId, $agence) {
            // 1.
            $q->where(fn (Builder $a) => $a->where($q->qualifyColumn('created_by_id'), $user->id)
                ->where(fn (Builder $m) => $m->whereNull($agence)->orWhereIn($agence, $memberAgencyIds)))
                // 2.
                ->orWhereHas('property', fn (Builder $p) => BailleurDuBien::restreindre($p->withTrashed(), $user))
                // 3.
                ->orWhereHas('customer', fn (Builder $c) => $c->where('user_id', $user->id));
            // 4.
            if ($staffAgencyId !== null) {
                $q->orWhere($agence, $staffAgencyId);
            }
        });
    }

    public static function peut(User $user, Booking $booking): bool
    {
        $property = self::bien($booking);

        return $user->agitEnConsole()
            // 1.
            || BasePolicy::auteurEncoreMembre($user, $booking->created_by_id, $booking->agency_id)
            // 2.
            || ($property !== null && BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property))
            // 3.
            || ($booking->customer !== null && (int) $booking->customer->user_id === (int) $user->id)
            // 4.
            || AgenceDuLecteur::personnel($user, $booking->agency_id);
    }

    /**
     * TCK-3243 (ADR-0138, amendement du 2026-12-23) — le bien de la réservation, corbeille comprise : la forme de
     * {@see InventairesLisibles}. Chargée à `null` (un bien en corbeille, sous `SoftDeletes`) ou absente, la relation se relit
     * sans être reposée sur le modèle. `BookingPolicy` et `BookingMoneyAccess` lisent le bien par ici aussi.
     */
    public static function bien(Booking $booking): ?Property
    {
        if ($booking->property_id === null) {
            return null;
        }

        return ($booking->relationLoaded('property') ? $booking->property : null)
            ?? Property::withTrashed()->find($booking->property_id);
    }
}
