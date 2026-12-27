<?php

namespace App\Services\Lease;

use App\Models\Enums\TaskPriority;
use App\Models\Enums\TaskStatus;
use App\Models\LeasePayment;
use App\Models\Task;
use App\Services\Invoice\InvoiceRefundTaskService;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Payments\DuplicatePayments;
use Illuminate\Support\Facades\DB;

/**
 * P352.07 (ADR-0159, point 12) — la tâche « remboursement à traiter » d'une échéance payée deux fois, comme
 * {@see InvoiceRefundTaskService} : une par échéance (`metadata.lease_payment_id`), sur la fiche du locataire, une tâche n'admettant
 * pas de bail pour objet. Encaissé par la plateforme, le doublon n'en ouvre pas : la console le suit.
 */
class LeaseDuplicateRefundTaskService
{
    public const KIND = 'lease_duplicate_refund';

    /** Ouvre la tâche, ou rouvre celle que le remboursement d'un doublon précédent avait close. */
    public function openFor(LeasePayment $payment): ?Task
    {
        return DB::transaction(function () use ($payment): ?Task {
            // Le point de sérialisation : deux encaissements concurrents n'ouvrent pas deux tâches.
            $payment = LeasePayment::query()->whereKey($payment->getKey())->lockForUpdate()->firstOrFail();
            $lease = $payment->lease()->withTrashed()->with(['tenant'])->first();
            if ($lease?->tenant === null || ! DuplicatePayments::anyRefundPending($payment->metadata, false)) {
                return null;
            }

            $existing = $this->taskFor($payment);
            if ($existing !== null) {
                $existing->update(['status' => TaskStatus::Open, 'completed_at' => null]);

                return $existing;
            }

            return Task::create([
                'title' => __('money_out.duplicate_refund_task.title', ['reference' => $payment->reference_number ?? (string) $payment->id]),
                'taskable_type' => $lease->tenant->getMorphClass(),
                'taskable_id' => $lease->tenant->getKey(),
                'assigned_to_id' => AdminsDeLAgence::destinataires($lease->agency_id !== null ? (int) $lease->agency_id : null)->first()?->id,
                'status' => TaskStatus::Open,
                'priority' => TaskPriority::High,
                'metadata' => ['kind' => self::KIND, 'lease_payment_id' => (int) $payment->id],
            ]);
        });
    }

    /** Clôt la tâche quand l'agence n'a plus aucun doublon de l'échéance à rendre. */
    public function closeIfSettled(LeasePayment $payment): void
    {
        if (DuplicatePayments::anyRefundPending($payment->metadata, false)) {
            return;
        }

        $task = $this->taskFor($payment);
        if ($task !== null && ! in_array($task->status, [TaskStatus::Done, TaskStatus::Cancelled], true)) {
            $task->update(['status' => TaskStatus::Done, 'completed_at' => now()]);
        }
    }

    private function taskFor(LeasePayment $payment): ?Task
    {
        return Task::query()
            ->where('metadata->kind', self::KIND)
            ->where('metadata->lease_payment_id', (int) $payment->id)
            ->first();
    }
}
