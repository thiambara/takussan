<?php

namespace App\Services\Invoice;

use App\Models\Enums\TaskPriority;
use App\Models\Enums\TaskStatus;
use App\Models\Invoice;
use App\Models\Task;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payments\SuiveursDuPaiement;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3742 (P320.02) — la tâche « remboursement à traiter » d'une facture encaissée une fois de trop. Une
 * tâche n'admet pas de facture pour objet (`TachesLisibles::PARENTS`) : elle tient à la fiche du client, et
 * `metadata.invoice_id` désigne la facture. Elle SIGNALE : aucun argent ne bouge ici.
 * Un doublon encaissé par la plateforme n'en ouvre pas : la console le suit (ADR-0159, point 7).
 */
class InvoiceRefundTaskService
{
    public const KIND = 'invoice_refund';

    public function __construct(private readonly SuiveursDuPaiement $suiveurs) {}

    /** Ouvre la tâche, ou rouvre celle que le remboursement d'un doublon précédent avait close. */
    public function openFor(Invoice $invoice): ?Task
    {
        return DB::transaction(function () use ($invoice): ?Task {
            // Le point de sérialisation : deux encaissements concurrents n'ouvrent pas deux tâches.
            $invoice = Invoice::query()->with(['customer', 'issuer'])->whereKey($invoice->getKey())->lockForUpdate()->firstOrFail();
            if ($invoice->customer === null || ! DuplicatePayments::anyRefundPending($invoice->metadata, false)) {
                return null;
            }

            $existing = $this->taskFor($invoice);
            if ($existing !== null) {
                $existing->update(['status' => TaskStatus::Open, 'completed_at' => null]);

                return $existing;
            }

            return Task::create([
                'title' => __('invoices.refund_task.title', ['reference' => $invoice->reference_number ?? (string) $invoice->id]),
                'taskable_type' => $invoice->customer->getMorphClass(),
                'taskable_id' => $invoice->customer->getKey(),
                'assigned_to_id' => $this->suiveurs->deLaFacture($invoice)->first()?->id,
                'status' => TaskStatus::Open,
                'priority' => TaskPriority::High,
                'metadata' => ['kind' => self::KIND, 'invoice_id' => (int) $invoice->id],
            ]);
        });
    }

    /** Clôt la tâche quand plus aucun doublon de la facture n'attend son remboursement. */
    public function closeIfSettled(Invoice $invoice): void
    {
        if (DuplicatePayments::anyRefundPending($invoice->metadata, false)) {
            return;
        }

        $task = $this->taskFor($invoice);
        if ($task !== null && ! in_array($task->status, [TaskStatus::Done, TaskStatus::Cancelled], true)) {
            $task->update(['status' => TaskStatus::Done, 'completed_at' => now()]);
        }
    }

    private function taskFor(Invoice $invoice): ?Task
    {
        return Task::query()
            ->where('metadata->kind', self::KIND)
            ->where('metadata->invoice_id', (int) $invoice->id)
            ->first();
    }
}
