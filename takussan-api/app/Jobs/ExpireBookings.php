<?php

namespace App\Jobs;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Services\Admin\TempsDeMaintenance;
use App\Services\Booking\BookingExpirationService;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * Expire les demandes `pending` dont l'échéance propre (`expires_at`) est passée.
 *
 * TCK-596 — par la voie unique de `BookingExpirationService::expire()`, une réservation à la
 * fois : le `update` de masse du seul statut ne posait ni `expired_at` ni `expiry_reason`, ne
 * journalisait rien et ne prévenait personne. Les identifiants sont lus par paquets, et chaque
 * réservation est relue sous verrou par le service.
 *
 * TCK-3492 (P282.03) — une demande qui lève est rapportée et ne retient ni les suivantes, ni les
 * contre-offres échues ; la tâche finit en échec.
 */
class ExpireBookings implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public const CHUNK = 100;

    public function handle(?BookingExpirationService $expirations = null): void
    {
        // TCK-3524 (P294.06, ADR-0147) — la fenêtre refuse la réponse : rien n'expire. Le passage qui suit rattrape.
        $maintenance = app(TempsDeMaintenance::class);
        if ($maintenance->fenetreOuverte()) {
            return;
        }

        $expirations ??= app(BookingExpirationService::class);
        $echecs = new EchecsIsoles;

        Booking::query()
            ->where(fn (Builder $q) => $q
                ->where(fn (Builder $propre) => $maintenance->whereEchue($propre, 'expires_at'))
                // TCK-3761 (P325.04) — sans agence, cette tâche est la seule à borner un séjour à son jour d'arrivée.
                ->orWhere(fn (Builder $sejour) => $expirations->whereArriveePassee(
                    $sejour->whereNull('agency_id')->whereNotNull('expires_at'),
                )))
            ->where('status', BookingStatus::Pending)
            ->whereNull('expired_at')
            ->select('id')
            ->chunkById(self::CHUNK, function ($rows) use ($expirations, $echecs): void {
                foreach (Booking::query()->whereKey($rows->pluck('id'))->get() as $booking) {
                    $echecs->isoler(
                        ['booking_id' => $booking->id],
                        fn () => $expirations->expire($booking, BookingExpirationService::REASON_DEADLINE),
                    );
                }
            });

        // TCK-2873 (ADR-0110 § 5) — et les contre-offres échues, sans toucher à leur offre.
        $expirations->expireCounterOffers($echecs);

        $echecs->relancerLePremier();
    }
}
