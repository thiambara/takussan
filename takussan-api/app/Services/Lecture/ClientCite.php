<?php

namespace App\Services\Lecture;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\User;

/**
 * P309 (ADR-0031, amendement du 2026-12-25, point 1) — citer un client dans la suite d'un objet qui le porte déjà.
 * Un geste qui nomme un client exige de lire sa fiche ({@see ClientsLisibles}), sauf si l'objet d'où vient le geste
 * porte ce client et que l'auteur lit cet objet. L'exception vaut pour ce client seul, et n'ouvre pas sa fiche.
 */
final class ClientCite
{
    /** TCK-3695 (P309.01) — le client de la réservation d'où naît le bail. */
    public static function parLaReservation(User $user, Customer $customer, ?Booking $booking): bool
    {
        return $booking !== null
            && (int) $booking->customer_id === (int) $customer->getKey()
            && $user->can('view', $booking);
    }
}
