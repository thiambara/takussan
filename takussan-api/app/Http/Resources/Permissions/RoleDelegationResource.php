<?php

namespace App\Http\Resources\Permissions;

use App\Http\Resources\Bases\BaseResource;
use App\Models\RoleDelegation;
use Illuminate\Http\Request;

class RoleDelegationResource extends BaseResource
{
    /** @var RoleDelegation */
    public $resource;

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->resource->id,
            'user_id' => $this->resource->user_id,
            'user' => $this->whenLoaded('user', fn () => [
                'id' => $this->resource->user->id,
                'first_name' => $this->resource->user->first_name,
                'last_name' => $this->resource->user->last_name,
                'email' => $this->resource->user->email,
            ]),
            'delegator_id' => $this->resource->delegator_id,
            'delegator' => $this->whenLoaded('delegator', fn () => [
                'id' => $this->resource->delegator->id,
                'first_name' => $this->resource->delegator->first_name,
                'last_name' => $this->resource->delegator->last_name,
            ]),
            'agency_id' => $this->resource->agency_id,
            'role' => $this->resource->role,
            'role_label' => $this->translateRole($this->resource->role),
            'status' => $this->resource->status?->value,
            'status_label' => $this->translateStatus($this->resource->status?->value),
            // P275.03 (TCK-3337) — en cours, mais sans effet : son auteur est suspendu dans l'agence.
            'author_suspended' => $this->resource->estSansEffetParSuspension(),
            'starts_at' => $this->iso($this->resource->starts_at),
            'ends_at' => $this->iso($this->resource->ends_at),
            'reason' => $this->resource->reason,
            'activated_at' => $this->iso($this->resource->activated_at),
            'expired_at' => $this->iso($this->resource->expired_at),
            'revoked_at' => $this->iso($this->resource->revoked_at),
            'revoked_by' => $this->whenLoaded('revokedBy', fn () => $this->resource->revokedBy?->id),
            // TCK-2666 (ADR-0035, amendement du 2026-11-10) — l'absence que la délégation couvre ;
            // `null` pour une délégation ordinaire.
            'covers_absence' => $this->whenLoaded('coversAbsence', fn () => $this->resource->coversAbsence === null ? null : [
                'id' => $this->resource->coversAbsence->id,
                'absent' => $this->resource->coversAbsence->replaces === null ? null : [
                    'id' => $this->resource->coversAbsence->replaces->id,
                    'name' => $this->resource->coversAbsence->replaces->nameWithoutContact(),
                ],
            ]),
            'created_at' => $this->iso($this->resource->created_at),
            'updated_at' => $this->iso($this->resource->updated_at),
        ];
    }

    private function translateRole(string $role): string
    {
        return match ($role) {
            'agency_admin' => 'Administrateur d\'agence',
            'agent' => 'Agent',
            'owner' => 'Propriétaire',
            default => $role,
        };
    }

    private function translateStatus(?string $status): string
    {
        return match ($status) {
            'scheduled' => 'À venir',
            'active' => 'Actif',
            'expired' => 'Expiré',
            'revoked' => 'Révoqué',
            default => $status ?? 'Unknown',
        };
    }
}
