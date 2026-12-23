<?php

namespace App\Http\Resources\Api\Admin;

use App\Domain\Alerts\AlertableEvents;
use App\Http\Resources\Bases\BaseResource;
use App\Models\AlertDelivery;
use App\Models\AlertTrigger;
use App\Services\Admin\AlertTriggerService;
use Illuminate\Http\Request;

/**
 * TCK-3034 (ADR-0142 § 7) — un déclenchement d'alerte tel que la console le lit. `event` est une CLÉ, que le front
 * traduit ; `subject.label` et `actor` sont résolus par {@see AlertTriggerService::hydrate()}. Aucune URL de
 * webhook : un envoi ne montre que l'hôte (`recipient_label`).
 *
 * @property AlertTrigger $resource
 */
class AlertTriggerResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        $trigger = $this->resource;
        $acknowledgedBy = $trigger->relationLoaded('acknowledgedBy') ? $trigger->acknowledgedBy : null;
        $actor = $trigger->relationLoaded('actorUser') ? $trigger->getRelation('actorUser') : null;

        return [
            'id' => $trigger->id,
            'event' => $trigger->event,
            'family' => AlertableEvents::family($trigger->event),
            'is_state' => AlertableEvents::isState($trigger->event),
            'state' => $trigger->state(),
            'triggered_at' => $this->iso($trigger->triggered_at),
            'acknowledged_at' => $this->iso($trigger->acknowledged_at),
            'acknowledged_by' => $acknowledgedBy === null ? null : ['id' => $acknowledgedBy->id, 'name' => $acknowledgedBy->full_name],
            'resolved_at' => $this->iso($trigger->resolved_at),
            'resolution' => $trigger->resolution,
            'subject' => $trigger->getAttribute('subject_summary'),
            'actor' => $actor === null ? null : ['id' => $actor->id, 'name' => $actor->full_name],
            'detail' => (object) ($trigger->detail ?? []),
            'deliveries' => $this->when($trigger->relationLoaded('deliveries'), fn () => $trigger->deliveries
                ->sortBy('id')
                ->values()
                ->map(fn (AlertDelivery $delivery): array => [
                    'channel' => $delivery->channel,
                    'recipient_label' => $delivery->recipient_label,
                    'status' => $delivery->status,
                    'error_code' => $delivery->error_code,
                    'sent_at' => $this->iso($delivery->sent_at),
                ])
                ->all()),
        ];
    }
}
