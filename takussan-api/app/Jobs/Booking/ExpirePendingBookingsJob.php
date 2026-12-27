<?php

namespace App\Jobs\Booking;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Jobs\Concerns\RunsOnLongQueue;
use App\Services\Admin\TempsDeMaintenance;
use App\Services\Booking\BookingExpirationService;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

class ExpirePendingBookingsJob implements ShouldQueue
{
    use AlertsOnFirstFailure {
        AlertsOnFirstFailure::failed as private alerterAuPremierEchec;
    }
    use Dispatchable, InteractsWithQueue, Queueable, RunsOnLongQueue, SerializesModels;

    /**
     * The number of times the job may be attempted.
     */
    public $tries = 3;

    /**
     * The number of seconds the job can run before timing out.
     */
    public $timeout = 300;

    public function __construct()
    {
        $this->onLongQueue();
    }

    /**
     * Execute the job.
     */
    public function handle(BookingExpirationService $service): void
    {
        // TCK-3524 (P294.06, ADR-0147) — la fenêtre refuse la réponse : rien n'expire. Le passage qui suit rattrape.
        if (app(TempsDeMaintenance::class)->fenetreOuverte()) {
            return;
        }

        Log::info('ExpirePendingBookingsJob: Starting expiration sweep');

        $result = $service->expirePendingBookings();

        Log::info('ExpirePendingBookingsJob: Completed', [
            'expired_count' => $result['expired_count'],
            'errors' => count($result['errors']),
        ]);

        if (! empty($result['errors'])) {
            foreach ($result['errors'] as $error) {
                Log::warning('ExpirePendingBookingsJob: Error during expiration', ['error' => $error]);
            }
        }
    }

    /**
     * Handle a job failure.
     */
    public function failed(\Throwable $exception): void
    {
        // TCK-601 (ADR-0044 §2) — ni le message ni `getTraceAsString()` (arguments compris).
        Log::error('ExpirePendingBookingsJob: Job failed', SafeExceptionContext::of($exception));
        $this->alerterAuPremierEchec($exception);
    }
}
