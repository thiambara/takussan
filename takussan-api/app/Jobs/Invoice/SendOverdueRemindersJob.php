<?php

namespace App\Jobs\Invoice;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Services\Invoice\OverdueReminderService;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * TCK-092 — Daily sweep dispatching overdue-invoice reminders one per
 * configured offset (default 3 / 7 / 15 days past `due_date`).
 *
 * Per-agency fan-out: the service is called once per agency bucket so
 * the chunk-based queries stay tenant-scoped and cannot leak invoices
 * across agencies. The `null` bucket covers platform-issued invoices
 * with no agency.
 *
 * P282.07 (TCK-3494) — an invoice whose reminder fails does not stop the others; the run then fails.
 */
class SendOverdueRemindersJob implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(OverdueReminderService $service): int
    {
        $now = now();
        $sent = 0;
        $echecs = new EchecsIsoles;

        $agencies = $service->agenciesWithRemindableInvoices($now);

        foreach ($agencies as $agencyId) {
            $echecs->isoler(['agency_id' => (int) $agencyId], function () use ($service, $agencyId, $now, $echecs, &$sent): void {
                $sent += $service->sendForAgency($agencyId, $now, $echecs);
            });
        }
        $echecs->relancerLePremier();

        return $sent;
    }
}
