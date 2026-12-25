<?php

namespace Tests\Feature\Maintenance;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Invitation;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Notifications\InvitationAcceptedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\MaintenanceActors;

/**
 * P305.05 (TCK-3593) — la fiche dit à l'agence qui elle a invité POUR cette intervention, et si l'invité a rejoint sans
 * répondre ; le courriel d'acceptation nomme l'intervention. Servi à qui gère l'intervention dans l'agence qui a invité.
 */
class InvitesDeLInterventionTest extends ApiTestCase
{
    use CreatesAgencyMembers, MaintenanceActors, RefreshDatabase;

    public function test_les_deux_etats_et_l_echeance_indicative(): void
    {
        $this->travelTo(Carbon::parse('2026-12-01 10:00:00', 'UTC'));
        ['mr' => $mr, 'agency' => $agency] = $this->libre();
        $invitation = $this->inviter($mr, $agency);

        Sanctum::actingAs($this->agentOf($agency));
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()->assertJsonPath('data.invited_providers', [[
            'id' => $invitation->id,
            'name' => 'Demba Sow',
            'state' => 'sent',
            'invited_at' => '2026-12-01T10:00:00+00:00',
            'respond_by' => '2026-12-03T10:00:00+00:00',
        ]]);

        $invite = User::factory()->create(['first_name' => 'Demba', 'last_name' => 'Sow Fall']);
        $invitation->forceFill(['status' => InvitationStatus::Accepted, 'accepted_at' => now(), 'invited_user_id' => $invite->id])->save();
        $agency->forceFill(['settings' => ['maintenance_provider_response_hours' => 0]])->save();
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()
            ->assertJsonPath('data.invited_providers.0.state', 'accepted')
            // Le nom confirmé à l'acceptation prime celui que l'agence avait saisi ; aucun délai réglé, aucune échéance.
            ->assertJsonPath('data.invited_providers.0.name', 'Demba Sow Fall')
            ->assertJsonPath('data.invited_providers.0.respond_by', null);
    }

    public function test_lien_consomme_intervention_prise_ou_invitation_close_ne_rendent_aucune_ligne(): void
    {
        ['mr' => $mr, 'agency' => $agency, 'provider' => $prestataire] = $this->libre();
        $invitation = $this->inviter($mr, $agency, InvitationStatus::Accepted);
        Sanctum::actingAs($this->agentOf($agency));
        $lignes = fn (): array => $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()->json('data.invited_providers');
        $this->assertCount(1, $lignes());

        $mr->forceFill(['assigned_to' => $prestataire->id])->save();
        $this->assertSame([], $lignes());
        $mr->forceFill(['assigned_to' => null, 'status' => MaintenanceStatus::Cancelled])->save();
        $this->assertSame([], $lignes());
        $mr->forceFill(['status' => MaintenanceStatus::Open])->save();

        $invitation->forceFill(['metadata' => [...$invitation->metadata, 'deep_link_consumed_at' => now()->toIso8601String()]])->save();
        $this->assertSame([], $lignes());

        $this->inviter($mr, $agency, InvitationStatus::Revoked);
        $this->inviter($mr, $agency)->forceFill(['expires_at' => now()->subDay()])->save();
        $this->assertSame([], $lignes());
    }

    public function test_l_invitation_d_une_autre_agence_ou_d_une_autre_intervention_est_absente(): void
    {
        ['mr' => $mr, 'agency' => $agency] = $this->libre();
        $this->inviter($mr, Agency::factory()->create());
        ['mr' => $autre] = $this->libre();
        $this->inviter($autre, $agency);

        Sanctum::actingAs($this->agentOf($agency));
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()->assertJsonPath('data.invited_providers', []);
    }

    public function test_cle_absente_pour_qui_ne_gere_pas_l_intervention(): void
    {
        ['mr' => $mr, 'agency' => $agency, 'landlord' => $bailleur, 'tenant' => $locataire] = $this->libre();
        $this->inviter($mr, $agency);

        foreach ([
            'locataire' => $locataire,
            'bailleur' => $bailleur,
            'agent sans maintenance.assign' => $this->agentWithout($agency, Capability::MaintenanceAssign),
        ] as $qui => $lecteur) {
            Sanctum::actingAs($lecteur);
            $this->assertArrayNotHasKey('invited_providers', $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()->json('data'), $qui);
        }

        // Le prestataire assigné lit la demande ; il n'apprend pas qui d'autre l'agence avait invité.
        ['mr' => $tenue, 'agency' => $sienne, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        $this->inviter($tenue, $sienne);
        Sanctum::actingAs($prestataire);
        $this->assertArrayNotHasKey('invited_providers', $this->getJson("/api/maintenance-requests/{$tenue->id}")->assertOk()->json('data'));
    }

    public function test_le_courriel_d_acceptation_nomme_l_intervention_de_l_agence(): void
    {
        ['mr' => $mr, 'agency' => $agency] = $this->libre(['title' => 'Fuite sous évier']);
        $corps = fn (Invitation $invitation): string => implode("\n", (new InvitationAcceptedNotification($invitation))->toMail(User::factory()->create())->introLines);

        $texte = $corps($this->inviter($mr, $agency, InvitationStatus::Accepted));
        $this->assertStringContainsString('Fuite sous évier', $texte);
        $this->assertStringContainsString($mr->reference(), $texte);

        // Ni une intervention d'une autre agence, ni une invitation sans intervention, ne sont nommées.
        $this->assertStringNotContainsString('INT-', $corps($this->inviter($mr, Agency::factory()->create(), InvitationStatus::Accepted)));
        $this->assertStringNotContainsString('INT-', $corps(Invitation::factory()->accepted()->create(['agency_id' => $agency->id, 'metadata' => null])));
    }

    /** @return array<string, mixed> */
    private function libre(array $attributs = []): array
    {
        return $this->maintenanceScenario(MaintenanceStatus::Open, ['assigned_to' => null, ...$attributs]);
    }

    private function inviter(MaintenanceRequest $mr, Agency $agence, InvitationStatus $statut = InvitationStatus::Sent): Invitation
    {
        $sp = ServiceProviderProfile::factory()->create(['user_id' => null]);

        return Invitation::factory()->create([
            'agency_id' => $agence->id,
            'role' => 'service_provider',
            'invitable_type' => $sp->getMorphClass(),
            'invitable_id' => $sp->id,
            'status' => $statut,
            'accepted_at' => $statut === InvitationStatus::Accepted ? now() : null,
            'metadata' => ['first_name' => 'Demba', 'last_name' => 'Sow', 'from_maintenance_request_id' => $mr->id],
        ]);
    }
}
