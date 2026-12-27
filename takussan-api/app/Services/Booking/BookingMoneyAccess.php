<?php

namespace App\Services\Booking;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Policies\BasePolicy;
use App\Services\Lecture\AgenceDuLecteur;
use App\Services\Lecture\ReservationsLisibles;
use App\Services\Property\BailleurDuBien;

/**
 * TCK-596 — qui touche à l'argent d'une réservation : l'enregistrement d'un paiement
 * (`POST bookings/{id}/payments`) et son remboursement (`POST booking-payments/{id}/refund`).
 *
 * Trois voies, et le client n'en est aucune pour le remboursement :
 *
 *   - le **bailleur direct** du bien, supprimé compris (`properties.user_id`, s'il y est propriétaire :
 *     {@see BailleurDuBien}), sauf s'il est suspendu ou parti (TCK-2753) dans l'agence du bien : il
 *     reste partie, il perd les écritures (ADR-0031 §2, ADR-0108 § 5) ;
 *   - le **personnel de l'agence de la réservation**, depuis l'espace ouvert de cette agence, comme la fiche
 *     ({@see AgenceDuLecteur::personnel()} ; TCK-3478, ADR-0031 amendé le 2026-12-24 : TCK-596 l'admettait depuis
 *     tout espace) — pour rembourser, titulaire de `bookings.refund` dans CETTE agence ;
 *     pour encaisser, de `payments.record` (TCK-3007) ;
 *   - le super-admin.
 *
 * Ni un autre bailleur de l'agence : `canManageBooking` acceptait « même agence », et l'accesseur
 * `agency_id` rend l'agence d'un `OwnerProfile` ; `store` comptait `isOwnerAt(agence)` comme du
 * personnel. Il enregistrait un acompte `paid` sur la réservation d'un autre bailleur.
 */
final class BookingMoneyAccess
{
    public static function isDirectLandlord(User $user, Booking $booking): bool
    {
        $property = ReservationsLisibles::bien($booking);
        $agencyId = self::agencyId($booking);

        // TCK-1718 (P160.01) — le créateur du bien n'en est bailleur que s'il y est propriétaire :
        // l'agent qui a saisi un bien d'agence rembourse au titre du personnel, sous `bookings.refund`.
        if ($property === null || ! BailleurDuBien::est($user, $property->user_id, $agencyId, $property)) {
            return false;
        }

        return $agencyId === null || ! $user->isBlockedOwnerAt($agencyId);
    }

    public static function isStaff(User $user, Booking $booking): bool
    {
        return AgenceDuLecteur::personnel($user, self::agencyId($booking));
    }

    /**
     * La capacité est jugée par le résolveur, pour l'agence de la réservation, et non par
     * `$user->can()` : `Gate::before` l'accorderait à tout super-admin.
     */
    public static function canRefund(User $user, Booking $booking): bool
    {
        return $user->agitEnConsole()
            || self::isDirectLandlord($user, $booking)
            || self::staffHolding($user, $booking, Capability::BookingsRefund);
    }

    /**
     * Peut enregistrer un paiement tel quel (`paid` compris) : jamais le client seul.
     *
     * TCK-3007 (ADR-0003 : un geste d'argent est une capacité) — le personnel, titulaire de
     * `payments.record` dans l'agence de la réservation. Il n'en fallait aucune : un rôle qui la retire
     * encaissait quand même, et la fiche, qui l'exigeait, cachait un geste que l'API acceptait.
     */
    public static function canRecordAsCollector(User $user, Booking $booking): bool
    {
        return $user->agitEnConsole()
            || self::isDirectLandlord($user, $booking)
            || self::staffHolding($user, $booking, Capability::PaymentsRecord);
    }

    /**
     * P349.06 (ADR-0158, point 3) — l'administrateur de l'agence de la réservation, jugé par `$capability`, que lui seul
     * tient par défaut ; sans agence, le bailleur direct.
     */
    public static function administre(User $user, Booking $booking, Capability $capability): bool
    {
        return $user->agitEnConsole()
            || (self::agencyId($booking) === null ? self::isDirectLandlord($user, $booking) : self::staffHolding($user, $booking, $capability));
    }

    /** Du personnel de l'agence de la réservation, titulaire de `$capability` dans CETTE agence. */
    private static function staffHolding(User $user, Booking $booking, Capability $capability): bool
    {
        // TCK-4086 — ni encaisser, ni rembourser, ni annuler un acompte sur sa propre réservation.
        if (! self::isStaff($user, $booking) || BasePolicy::estLeClient($user, $booking->customer)) {
            return false;
        }

        $agency = Agency::query()->find(self::agencyId($booking));

        return $agency !== null && $user->canActAt($capability, $agency);
    }

    private static function agencyId(Booking $booking): ?int
    {
        $id = $booking->agency_id ?? ReservationsLisibles::bien($booking)?->agency_id;

        return $id !== null ? (int) $id : null;
    }
}
