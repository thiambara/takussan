<?php

namespace App\Services\Lecture;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;

/**
 * P309 (ADR-0031, amendement du 2026-12-25, point 1) — citer un client dans la suite d'un objet qui le porte déjà.
 * Un geste qui nomme un client exige de lire sa fiche ({@see ClientsLisibles}), sauf si l'objet d'où vient le geste
 * porte ce client et que l'auteur lit cet objet. L'exception vaut pour ce client seul, et n'ouvre pas sa fiche.
 */
final class ClientCite
{
    /** TCK-3697 — les champs par lesquels une visite, une réservation ou une tâche cite l'objet d'où elle naît. */
    public const CHAMPS = ['from_visit_id', 'from_booking_id'];

    /**
     * TCK-3697 (P309.04) — le client de la visite ou de la candidature citée. Réservé au personnel de l'agence de la
     * fiche : ces suites écrivent dans son CRM. Un objet absent, non lu ou d'un autre client n'ouvre rien, sans dire lequel.
     *
     * @param  array<string, mixed>  $source  le corps reçu, avec {@see self::CHAMPS}
     */
    public static function dansLaSuiteDe(User $user, Customer $customer, array $source): bool
    {
        if (! PersonnelDeLAgence::personnelActifDe($user, $customer->agency_id)) {
            return false;
        }

        $visite = is_numeric($source['from_visit_id'] ?? null) ? PropertyVisit::query()
            ->whereKey((int) $source['from_visit_id'])->where('customer_id', $customer->getKey())->first() : null;
        if ($visite !== null && $user->can('view', $visite)) {
            return true;
        }

        return is_numeric($source['from_booking_id'] ?? null) && self::parLaReservation($user, $customer, Booking::query()
            ->whereKey((int) $source['from_booking_id'])->where('kind', BookingKind::Application->value)->first());
    }

    /** TCK-3695 (P309.01) — le client de la réservation d'où naît le bail. */
    public static function parLaReservation(User $user, Customer $customer, ?Booking $booking): bool
    {
        return $booking !== null
            && (int) $booking->customer_id === (int) $customer->getKey()
            && $user->can('view', $booking);
    }
}
