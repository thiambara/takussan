<?php

namespace Tests\Concerns;

use App\Models\Enums\CollaboratorRole;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use Laravel\Sanctum\Sanctum;

/**
 * TCK-4033 (P341.07) — l'équipe d'un bien telle que l'application la fait : l'administrateur de l'agence désigne
 * l'agent responsable ou ajoute un collaborateur par sa route. Aucune ne pose `accepted_at` ; une fabrique qui le
 * posait a tenu des règles que personne ne pouvait remplir.
 */
trait DesignatesPropertyCollaborators
{
    protected function parLaRoute(Property $property, User $user, CollaboratorRole $role = CollaboratorRole::Agent): void
    {
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $property->agency_id]);
        Sanctum::actingAs($admin);

        if ($role === CollaboratorRole::Agent) {
            $this->putJson("/api/properties/{$property->id}/assigned-agent", ['user_id' => $user->id])->assertOk();
        } else {
            $this->postJson("/api/properties/{$property->id}/collaborators", ['user_id' => $user->id, 'role' => $role->value])->assertCreated();
        }

        $this->assertNull(PropertyCollaborator::query()->where('property_id', $property->id)->where('user_id', $user->id)->sole()->accepted_at);
    }
}
