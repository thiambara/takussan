<?php

namespace App\Services\Lecture;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\ContactDeLAgenceDuBien;
use App\Support\CaseInsensitive;
use Illuminate\Database\Eloquent\Builder;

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

        if (self::visite($user, $customer, $source) !== null) {
            return true;
        }

        return is_numeric($source['from_booking_id'] ?? null) && self::parLaReservation($user, $customer, Booking::query()
            ->whereKey((int) $source['from_booking_id'])->where('kind', BookingKind::Application->value)->first());
    }

    /**
     * TCK-4040 (P350.03) — la visite citée, si elle est celle de ce client et que l'auteur la lit.
     *
     * @param  array<string, mixed>  $source  le corps reçu, avec {@see self::CHAMPS}
     */
    public static function visite(User $user, Customer $customer, array $source): ?PropertyVisit
    {
        $visite = is_numeric($source['from_visit_id'] ?? null) ? PropertyVisit::query()
            ->whereKey((int) $source['from_visit_id'])->where('customer_id', $customer->getKey())->first() : null;

        return $visite !== null && $user->can('view', $visite) ? $visite : null;
    }

    /** TCK-3695 (P309.01) — le client de la réservation d'où naît le bail. */
    public static function parLaReservation(User $user, Customer $customer, ?Booking $booking): bool
    {
        return $booking !== null
            && (int) $booking->customer_id === (int) $customer->getKey()
            && $user->can('view', $booking);
    }

    /**
     * TCK-3699 (P309.02) — les clients que le bailleur de ce bien peut nommer à son bail : ceux de ses réservations et de ses
     * baux, de l'agence du bien quand il en a une ({@see ContactDeLAgenceDuBien}). Personne d'autre que lui n'en tire rien.
     * TCK-4031 (P341.03 ; amendement du 2026-12-26) — et les fiches nées d'une demande de contact qu'il a convertie.
     *
     * @return Builder<Customer>
     */
    public static function duBailleur(User $user, Property $property, ?string $recherche = null): Builder
    {
        $clients = Customer::query()
            ->where(fn (Builder $q) => $q
                ->whereIn('id', Booking::query()->select('customer_id')->whereNotNull('customer_id')
                    ->whereHas('property', fn (Builder $p) => BailleurDuBien::restreindre($p->withTrashed(), $user)))
                ->orWhereIn('id', BailleurDuBien::restreindre(Lease::query()->select('tenant_id'), $user, 'landlord_id'))
                ->orWhere(fn (Builder $converti) => $converti->where('added_by_id', $user->id)
                    ->whereIn('id', PropertyContactLead::query()->select('customer_id')->whereNotNull('customer_id'))))
            ->when($property->agency_id !== null, fn (Builder $q) => $q->where('agency_id', $property->agency_id));

        if (! BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property)) {
            $clients->whereRaw('false');
        }

        foreach (preg_split('/\s+/', trim((string) $recherche), -1, PREG_SPLIT_NO_EMPTY) as $mot) {
            $motif = '%'.addcslashes(CaseInsensitive::fold($mot), '\\%_').'%';
            $clients->where(fn (Builder $q) => $q
                ->whereRaw(CaseInsensitive::sql('first_name').' like ?', [$motif])
                ->orWhereRaw(CaseInsensitive::sql('last_name').' like ?', [$motif]));
        }

        return $clients;
    }
}
