<?php

namespace App\Jobs\Booking;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;

/**
 * TCK-1301 (P115.01, décision du porteur) — tâche quotidienne : une réservation `confirmed` dont la
 * date de fin est passée (la veille au plus tard) passe `completed`, tracé dans `activity_log`
 * (`booking_completed`, acteur nul). Avant, rien n'écrivait `completed` : le séjour mené restait
 * `confirmed`, donc annulable, et son annulation ouvrait une tâche de remboursement de l'acompte.
 *
 * Un séjour mené n'est pas une fermeture : ni `BookingClosed`, ni notification, ni tâche. Les
 * lecteurs de `completed` l'acceptent déjà : occupation (`PortfolioMetrics`), droit de noter le
 * bien (`ReviewEligibility`), refus d'annuler (`GestesDeLaReservation::annulable`, TCK-3007).
 *
 * TCK-2735 (ADR-0102 § 3) — seul un SÉJOUR est mené à sa date de fin. Une candidature ou une offre
 * confirmée a pour issue le bail ou la vente (`LeaseService` solde la réservation à la création du
 * bail) : elle reste `confirmed` après sa `end_date`.
 *
 * Idempotente : la sélection ne lit que des séjours `confirmed`, et chacun est rejugé sous son
 * verrou avant d'être écrit. TCK-3492 (P282.03) — un séjour qui lève est rapporté et n'arrête pas
 * les suivants ; la tâche finit en échec.
 */
class CompleteEndedBookingsJob implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(): int
    {
        $today = now()->toDateString();
        $completed = 0;
        $echecs = new EchecsIsoles;

        $this->candidates($today)
            ->select('id')
            ->chunkById(100, function ($chunk) use ($today, $echecs, &$completed) {
                foreach ($chunk as $booking) {
                    $echecs->isoler(['booking_id' => $booking->id], function () use ($booking, $today, &$completed): void {
                        if ($this->complete($booking->id, $today)) {
                            $completed++;
                        }
                    });
                }
            });
        $echecs->relancerLePremier();

        return $completed;
    }

    /** @return Builder<Booking> */
    private function candidates(string $today): Builder
    {
        return Booking::query()
            ->where('kind', BookingKind::Stay->value)
            ->where('status', BookingStatus::Confirmed->value)
            ->whereNotNull('end_date')
            ->where('end_date', '<', $today);
    }

    private function complete(int $bookingId, string $today): bool
    {
        return DB::transaction(function () use ($bookingId, $today): bool {
            $booking = $this->candidates($today)->whereKey($bookingId)->lockForUpdate()->first();
            if ($booking === null) {
                return false;
            }

            $booking->forceFill(['status' => BookingStatus::Completed])->save();

            activity('Booking')
                ->performedOn($booking)
                ->withProperties(['end_date' => $booking->end_date?->toDateString()])
                ->event('booking_completed')
                ->log('booking_completed');

            return true;
        });
    }
}
