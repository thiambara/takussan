<?php

namespace App\Policies;

use App\Models\BookingPayment;
use App\Models\User;
use App\Services\Booking\AnnulationDUnAcompte;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-306 — reprise de la branche `BookingPayment` de
 * `PaymentGatewayController::authorizeManage()`, un `instanceof` polymorphe sur trois types.
 *
 * Le test polymorphe devient trois policies, une par modèle : c'est Laravel qui choisit celle qui
 * s'applique, sur la classe réelle. La chaîne de `elseif` faisait le même travail à la main, et
 * son `$ok = false` initial rendait tout type non prévu refusé — comportement conservé, une
 * ability sans policy refuse.
 */
class BookingPaymentPolicy extends BasePolicy
{
    /** Personnel de l'agence de la réservation, propriétaire du bien, ou client. */
    public function update(User $user, Model $model): bool
    {
        if (! $model instanceof BookingPayment) {
            return false;
        }

        if ($user->agitEnConsole()) {
            return true;
        }

        $booking = $model->booking;

        if ($booking === null) {
            return false;
        }

        // TCK-587 — le personnel de l'agence, plus tout membre : un bailleur de l'agence gérait les
        // paiements des réservations des autres (ADR-0031).
        return $this->isStaffOf($user, $booking->agency_id)
            // TCK-1932 (P190.03, décision du porteur) — le bailleur du bien (`BailleurDuBien`), plus
            // l'agent qui l'a saisi : suspendu ou retiré, il ouvrait et vérifiait le paiement.
            || ($booking->property !== null && BailleurDuBien::est($user, $booking->property->user_id, $booking->property->agency_id, $booking->property))
            || ($booking->customer?->user_id === $user->id);
    }

    /**
     * TCK-3203 (P257.08, décision du porteur) — ouvrir le paiement en ligne : le client de la réservation
     * seul. Le personnel et le bailleur, que `update` admet, enregistrent les paiements reçus.
     */
    public function pay(User $user, BookingPayment $payment): bool
    {
        return $payment->booking !== null && GestesDeLaReservation::estLePayeurClient($user, $payment->booking);
    }

    /** P349.06 — « Saisi par erreur » : {@see AnnulationDUnAcompte::permis()}. */
    public function annul(User $user, BookingPayment $payment): bool
    {
        return AnnulationDUnAcompte::permis($user, $payment);
    }
}
