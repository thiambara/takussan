<?php

namespace App\Services\Payments;

use App\Models\Booking;
use App\Models\Invoice;
use App\Models\User;
use App\Services\Booking\BookingStakeholders;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Support\Collection;

/**
 * TCK-3740 (P320.01, décision du porteur) — qui, HORS le client, suit l'argent d'une réservation ou
 * d'une facture : les personnes de la réservation, ou l'émetteur de la facture ; à défaut de
 * personnel joignable parmi elles, les administrateurs actifs de l'agence.
 */
final class SuiveursDuPaiement
{
    public function __construct(
        private readonly BookingStakeholders $stakeholders,
        private readonly MembershipCapabilityResolver $membership,
    ) {}

    /** @return Collection<int, User> */
    public function deLaReservation(Booking $booking): Collection
    {
        $agencyId = $this->stakeholders->agencyId($booking);
        $clientId = $booking->customer?->user_id;
        $personnes = $this->stakeholders->for($booking)->reject(fn (User $user): bool => $user->id === $clientId);

        if (! $personnes->contains(fn (User $user): bool => $this->estDuPersonnel($user, $agencyId))) {
            $personnes = $personnes->merge(AdminsDeLAgence::destinataires($agencyId));
        }

        return $personnes->reject(fn (User $user): bool => $user->id === $clientId)->unique('id')->values();
    }

    /** @return Collection<int, User> */
    public function deLaFacture(Invoice $invoice): Collection
    {
        $agencyId = $invoice->agency_id !== null ? (int) $invoice->agency_id : null;
        $emetteur = $invoice->issuer;
        $destinataires = $this->estDuPersonnel($emetteur, $agencyId) ? collect([$emetteur]) : AdminsDeLAgence::destinataires($agencyId);

        return $destinataires->reject(fn (User $user): bool => $user->id === $invoice->customer?->user_id)->values();
    }

    /**
     * TCK-3746 (P320.04) — l'émetteur ET les administrateurs actifs, le client exclu.
     *
     * @return Collection<int, User>
     */
    public function emetteurEtAdministrateurs(Invoice $invoice): Collection
    {
        return $this->deLaFacture($invoice)
            ->merge(AdminsDeLAgence::destinataires($invoice->agency_id !== null ? (int) $invoice->agency_id : null))
            ->reject(fn (User $user): bool => $user->id === $invoice->customer?->user_id)
            ->unique('id')
            ->values();
    }

    private function estDuPersonnel(?User $user, ?int $agencyId): bool
    {
        return $user !== null && $agencyId !== null
            && PrimaryPropertyContact::joignable($user)
            && $this->membership->isStaffAt($user, $agencyId);
    }
}
