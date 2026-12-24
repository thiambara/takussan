<?php

namespace App\Http\Resources\Agency;

use App\Http\Resources\Bases\BaseResource;
use App\Models\AgencyRole;
use App\Models\AgencyRoleCapability;
use App\Models\User;
use App\Services\Membership\OctroiDeRole;
use Illuminate\Http\Request;

/**
 * TCK-279 — `AgencyRole` exposé à la console `/app/agency/roles` (ex-`/admin/roles`, ADR-0064).
 *
 * `capabilities` est une liste plate de valeurs (`properties.publish`, …)
 * et non d'objets pivot : c'est ce que la matrice de l'UI coche, et le
 * front possède les libellés (principe 5 — l'API émet des codes).
 *
 * @mixin AgencyRole
 */
class AgencyRoleResource extends BaseResource
{
    /**
     * @return array<string,mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'agency_id' => $this->agency_id,
            'name' => $this->name,
            'base_profile_type' => $this->enumValue($this->base_profile_type),
            'description' => $this->description,
            'is_system' => (bool) $this->is_system,
            'is_clonable' => (bool) $this->is_clonable,
            'capabilities' => $this->whenLoaded(
                'capabilities',
                fn () => $this->capabilities
                    ->map(static fn (AgencyRoleCapability $row): string => (string) $row->capability)
                    ->values()
                    ->all(),
                fn () => $this->capabilityEnums()->map(fn ($c) => $c->value)->all(),
            ),
            // Compte des profils portant ce rôle — l'UI en a besoin pour
            // griser « Supprimer » avant même de tenter le 409.
            'profiles_count' => $this->attachedProfilesCount(),
            // TCK-3507 — le lecteur porte ce rôle : il ne le modifie pas (`agency_role.own_role`), sauf l'administrateur
            // principal. L'éditeur se met en lecture seule au lieu d'offrir un enregistrement refusé.
            'own_role_locked' => in_array((int) $this->id, $this->rolesVerrouilles($request), true),
            'created_at' => $this->iso($this->created_at),
            'updated_at' => $this->iso($this->updated_at),
        ];
    }

    /**
     * Une lecture par requête, pas par ligne.
     *
     * @return list<int>
     */
    private function rolesVerrouilles(Request $request): array
    {
        $lecteur = $request->user();
        if (! $lecteur instanceof User) {
            return [];
        }
        $cle = "roles_verrouilles:{$lecteur->id}:{$this->agency_id}";
        if (! $request->attributes->has($cle)) {
            $request->attributes->set($cle, app(OctroiDeRole::class)->rolesVerrouilles($lecteur, (int) $this->agency_id));
        }

        return $request->attributes->get($cle);
    }
}
