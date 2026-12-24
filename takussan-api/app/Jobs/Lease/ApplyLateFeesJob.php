<?php

namespace App\Jobs\Lease;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Services\Lease\LateFeeCalculator;
use App\Support\Jobs\EchecsIsoles;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * TCK-087 — Sweeps overdue lease payments and applies the per-lease late
 * fee where applicable, agency by agency. Idempotent via
 * `late_fee_applied_at`.
 *
 * TCK-3492 (P282.03) — une échéance qui lève est rapportée et n'arrête pas les suivantes ; la tâche finit en échec.
 */
class ApplyLateFeesJob implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(LateFeeCalculator $calculator): int
    {
        $now = now();
        $applied = 0;
        $echecs = new EchecsIsoles;

        // Restrict to agencies that actually have leases configured for late
        // fees — keeps the per-agency fan-out bounded on tenants that haven't
        // opted in.
        $agencyIds = Lease::query()
            ->whereNotNull('late_fee_percent')
            ->where('late_fee_percent', '>', 0)
            ->select('agency_id')
            ->distinct()
            ->pluck('agency_id');

        foreach ($agencyIds as $agencyId) {
            $applied += $this->applyForAgency($calculator, $agencyId, $now, $echecs);
        }
        $echecs->relancerLePremier();

        return $applied;
    }

    protected function applyForAgency(LateFeeCalculator $calculator, ?int $agencyId, CarbonInterface $now, EchecsIsoles $echecs): int
    {
        $count = 0;

        $this->candidateQuery($agencyId, $now)
            ->chunkById(200, function ($chunk) use ($calculator, $now, $echecs, &$count) {
                foreach ($chunk as $payment) {
                    $echecs->isoler(['lease_payment_id' => $payment->id], function () use ($calculator, $payment, $now, &$count): void {
                        if ($calculator->apply($payment, $now) > 0.0) {
                            $count++;
                        }
                    });
                }
            }, 'lease_payments.id', 'id');

        return $count;
    }

    protected function candidateQuery(?int $agencyId, CarbonInterface $now)
    {
        $today = Carbon::instance($now)->toDateString();

        // TCK-594 (VERIF-594 passe 4, P4-7) — une caution rendue est due AU locataire : aucune
        // pénalité ne tombe sur elle, quoi que dure son approbation.
        // TCK-1149 (P81.03) — et plus largement, seul un loyer porte une pénalité de retard
        // (`LateFeeCalculator::isApplicable`) : la restitution de caution en sort avec les autres.
        return LeasePayment::query()
            ->with('lease')
            ->where('payment_type', LeasePaymentType::Rent->value)
            // TCK-607 (E11) — aucune pénalité sur un loyer postérieur à la sortie du bail.
            ->withinLeaseTerm()
            ->whereHas('lease', function ($q) use ($agencyId) {
                $q->whereNotNull('late_fee_percent')
                    ->where('late_fee_percent', '>', 0);

                if ($agencyId === null) {
                    $q->whereNull('agency_id');
                } else {
                    $q->where('agency_id', $agencyId);
                }
            })
            ->whereIn('status', [
                PaymentStatus::Pending,
                PaymentStatus::PartiallyPaid,
                PaymentStatus::Late,
            ])
            ->whereNull('late_fee_applied_at')
            ->whereNotNull('due_date')
            ->whereDate('due_date', '<=', $today);
    }
}
