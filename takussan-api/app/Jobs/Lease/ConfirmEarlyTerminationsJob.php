<?php

namespace App\Jobs\Lease;

use App\Exceptions\ApiError;
use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Services\Lease\EarlyTerminationService;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Validation\ValidationException;

/**
 * TCK-090 — Daily sweep that closes leases whose effective date has been
 * reached AND whose penalty invoice has been settled. The service-level
 * confirm() rejects unpaid penalties with 422 — we swallow that here so
 * the job stays idempotent and unpaid leases simply linger until paid.
 *
 * TCK-3492 (P282.03) — any other failure is reported with its lease, the sweep
 * goes on, and the job fails at the end.
 *
 * Bound queries via the dedicated index `leases_status_early_termination_idx`.
 */
class ConfirmEarlyTerminationsJob implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(EarlyTerminationService $service): int
    {
        $today = now()->startOfDay()->toDateString();
        $confirmed = 0;
        $echecs = new EchecsIsoles;

        // `early_termination_effective_date` is a DATE column — comparing
        // it directly against the date string keeps the planner on
        // `leases_status_early_termination_idx`. Wrapping the column in
        // `whereDate(...)` forces a function call on every row and skips
        // the index on PostgreSQL.
        Lease::query()
            ->where('status', LeaseStatus::Terminating->value)
            ->whereNotNull('early_termination_effective_date')
            ->where('early_termination_effective_date', '<=', $today)
            ->orderBy('id')
            ->chunkById(100, function ($chunk) use ($service, $echecs, &$confirmed) {
                foreach ($chunk as $lease) {
                    $echecs->isoler(['lease_id' => $lease->id], function () use ($service, $lease, &$confirmed): void {
                        if ($this->confirm($service, $lease)) {
                            $confirmed++;
                        }
                    });
                }
            });
        $echecs->relancerLePremier();

        return $confirmed;
    }

    /** Faux quand le bail doit rester en préavis : un refus attendu, pas un échec. */
    private function confirm(EarlyTerminationService $service, Lease $lease): bool
    {
        try {
            $service->confirm($lease);
        } catch (ValidationException) {
            // Penalty unpaid or window not yet open — leave the
            // lease in `terminating` for the next sweep.
            return false;
        } catch (ApiError $e) {
            // TCK-1151 — un loyer postérieur à la date d'effet est déjà réglé ou en
            // cours de paiement : le bail reste en préavis jusqu'au remboursement.
            if ($e->errorCode !== 'lease.termination_overlaps_paid_schedule') {
                throw $e;
            }

            return false;
        }

        return true;
    }
}
