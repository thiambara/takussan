<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\PrivacyRequest;
use Illuminate\Http\Request;

/** TCK-601 (G) — une ligne du registre des demandes de droits, telle que la console la lit. */
class PrivacyRequestResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        /** @var PrivacyRequest $entry */
        $entry = $this->resource;
        $proof = $entry->getFirstMedia('proof');

        return [
            'id' => $entry->id,
            'user_id' => $entry->user_id,
            'requester_name' => $entry->requester_name,
            'requester_contact' => $entry->requester_contact,
            'type' => $this->enumValue($entry->type),
            'channel' => $this->enumValue($entry->channel),
            'status' => $this->enumValue($entry->status),
            'received_at' => $this->iso($entry->received_at),
            'due_at' => $this->iso($entry->due_at),
            'answered_at' => $this->iso($entry->answered_at),
            'response_summary' => $entry->response_summary,
            'handled_by' => $entry->handler !== null ? ['id' => $entry->handler->id, 'name' => $entry->handler->full_name] : null,
            'data_export_id' => $entry->data_export_id,
            'account_deletion_request_id' => $entry->account_deletion_request_id,
            'is_overdue' => $entry->isOverdue(),
            // TCK-3081 — jours civils (Dakar) jusqu'à l'échéance, signé ; la personne reconnue, qui traite, et ce qui
            // répond (export, effacement), résolus pour la console.
            'days_left' => $entry->daysLeft(),
            'user' => $entry->user_id === null || $entry->user === null ? null : [
                'id' => $entry->user->id,
                'name' => $entry->user->full_name,
                'who' => $entry->getAttribute('admin_who') ?? [],
            ],
            'handler' => $entry->handler !== null ? ['id' => $entry->handler->id, 'name' => $entry->handler->full_name] : null,
            'data_export' => $entry->dataExport === null ? null : [
                'id' => $entry->dataExport->id,
                'status' => $this->enumValue($entry->dataExport->status),
                'created_at' => $this->iso($entry->dataExport->created_at),
                'expires_at' => $this->iso($entry->dataExport->expires_at),
            ],
            'erasure' => $entry->accountDeletionRequest === null ? null : [
                'scheduled_for' => $this->iso($entry->accountDeletionRequest->terme()),
                // L'effacement s'annule jusqu'à son exécution, à l'instant prévu.
                'cancellable_until' => $entry->accountDeletionRequest->executed_at === null
                    ? $this->iso($entry->accountDeletionRequest->terme())
                    : null,
                'obligations' => $entry->getAttribute('admin_obligations') ?? ['open_leases' => 0, 'payments_due' => 0, 'payouts_due' => 0, 'open_bookings' => 0],
            ],
            'proof' => $proof !== null ? ['file_name' => $proof->file_name, 'size' => (int) $proof->size] : null,
            'created_at' => $this->iso($entry->created_at),
        ];
    }
}
