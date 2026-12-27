<?php

namespace App\Services\Booking;

use App\Domain\Notifications\NotificationCode;
use App\Models\Booking;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Support\Facades\Log;

/**
 * TCK-3619 (P297.03) — par où l'agence joint le client d'une réservation, et l'avis au client SANS COMPTE,
 * au téléphone de sa fiche : la saisie en son nom (TCK-2579), l'acceptation, le refus et l'annulation.
 *
 * La ressource sert {@see self::joint()} (`customer_reach`) : l'écran ne promet que ce qui part d'ici.
 */
final class AvisAuClientSansCompte
{
    public const COMPTE = 'account';

    public const SMS = 'sms';

    public const AUCUN = 'none';

    public function __construct(private readonly NotificationService $notifications) {}

    /** `account`, `sms` (le téléphone de la fiche) ou `none` ; `null` sans client. */
    public static function joint(Booking $booking): ?string
    {
        $client = $booking->customer;
        if ($client === null) {
            return null;
        }

        return match (true) {
            $client->user !== null => self::COMPTE,
            ContactSansCompte::fromCustomer($client)->hasPhone() => self::SMS,
            default => self::AUCUN,
        };
    }

    /**
     * Ne fait rien pour un client avec compte : ses avis passent par lui. Un échec d'envoi se journalise et ne
     * casse jamais le geste.
     *
     * @param  array<string, mixed>  $facultatifs  des paramètres facultatifs du code, jamais une saisie libre
     */
    public function envoyer(Booking $booking, NotificationCode $code, array $facultatifs = []): void
    {
        $joint = self::joint($booking);
        if ($joint === self::AUCUN) {
            Log::info('[booking] avis au client non envoyé — fiche sans compte ni téléphone valide', [
                'booking_id' => $booking->id,
                'code' => $code->value,
            ]);
        }
        if ($joint !== self::SMS) {
            return;
        }

        try {
            $this->notifications->send(
                ContactSansCompte::fromCustomer($booking->customer),
                $code,
                BookingNotificationParams::for($booking, $code) + $facultatifs,
                null,
                agencyId: $booking->agency_id !== null ? (int) $booking->agency_id : null,
            );
        } catch (\Throwable $e) {
            Log::warning('[booking] avis au client en échec', [
                'booking_id' => $booking->id,
                'code' => $code->value,
            ] + SafeExceptionContext::of($e));
        }
    }
}
