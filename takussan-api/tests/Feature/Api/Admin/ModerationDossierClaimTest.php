<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\ModerationClaim;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;

/**
 * TCK-3050 — la prise en charge par DOSSIER : elle protège toutes les sources de l'objet ; une
 * prise de source existante reste lue (compatibilité pendant le déploiement).
 */
class ModerationDossierClaimTest extends ApiTestCase
{
    use RefreshDatabase;

    private User $a;

    private User $b;

    private Property $property;

    private PropertyReport $report;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->a = User::factory()->withTwoFactor()->create(['first_name' => 'Mariama', 'last_name' => 'Diallo']);
        $this->materializeRoleProfile($this->a, 'super_admin');
        $this->b = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($this->b, 'super_admin');

        $this->property = Property::factory()->create([
            'agency_id' => Agency::factory()->create()->id,
            'status' => PropertyStatus::PendingReview,
            'submitted_at' => now()->subDay(),
        ]);
        $this->report = PropertyReport::create(['property_id' => $this->property->id, 'reason' => 'fraud']);
    }

    private function key(): string
    {
        return "subject:property:{$this->property->id}";
    }

    /** AC8 — A prend le dossier ; B décide l'une de ses sources → 409. */
    public function test_a_claimed_dossier_protects_each_of_its_sources(): void
    {
        $this->actingAsApi($this->a);
        $this->postJson("/api/admin/moderation/{$this->key()}/claim")->assertOk()
            ->assertJsonPath('data.by.name', 'Mariama Diallo')
            ->assertJsonMissingPath('data.by.email');

        $dossier = $this->getJson('/api/admin/moderation/dossiers')->assertOk()->json('data.0');
        $this->assertSame($this->a->id, $dossier['claim']['by']['id']);

        $this->actingAsApi($this->b);
        $this->postJson("/api/admin/moderation/property_report:{$this->report->id}/decide", [
            'decision' => 'reject', 'reason_code' => 'off_topic',
        ])->assertStatus(409)->assertJsonPath('code', 'moderation.claimed_by_other');
        $this->postJson("/api/admin/moderation/property:{$this->property->id}/decide", ['decision' => 'approve'])
            ->assertStatus(409)->assertJsonPath('code', 'moderation.claimed_by_other');
        $this->postJson("/api/admin/moderation/{$this->key()}/claim")
            ->assertStatus(409)->assertJsonPath('code', 'moderation.claimed_by_other');
        $this->assertNull($this->report->refresh()->resolved_at);

        // A, qui tient le dossier, décide ; la dernière source fermée rend la prise du dossier.
        $this->actingAsApi($this->a);
        $this->postJson("/api/admin/moderation/property_report:{$this->report->id}/decide", [
            'decision' => 'reject', 'reason_code' => 'off_topic',
        ])->assertOk();
        $this->assertTrue(ModerationClaim::query()->where('item_key', $this->key())->exists());
        $this->postJson("/api/admin/moderation/property:{$this->property->id}/decide", ['decision' => 'approve'])->assertOk();
        $this->assertFalse(ModerationClaim::query()->where('item_key', $this->key())->exists());
    }

    /** Une prise de SOURCE (forme d'avant) reste lue par le dossier. */
    public function test_a_source_claim_is_still_read_by_the_dossier(): void
    {
        $this->actingAsApi($this->a);
        $this->postJson("/api/admin/moderation/property_report:{$this->report->id}/claim")->assertOk();

        $this->assertSame($this->a->id, $this->getJson('/api/admin/moderation/dossiers')->assertOk()->json('data.0.claim.by.id'));
    }

    public function test_releasing_a_dossier_and_claiming_a_closed_one(): void
    {
        $this->actingAsApi($this->a);
        $this->postJson("/api/admin/moderation/{$this->key()}/claim")->assertOk();
        $this->deleteJson("/api/admin/moderation/{$this->key()}/claim")->assertNoContent();
        $this->assertFalse(ModerationClaim::query()->where('item_key', $this->key())->exists());

        $closed = Property::factory()->published()->create(['agency_id' => $this->property->agency_id]);
        $this->postJson("/api/admin/moderation/subject:property:{$closed->id}/claim")
            ->assertStatus(409)->assertJsonPath('code', 'moderation.already_decided');
        $this->postJson('/api/admin/moderation/subject:lease:1/claim')->assertStatus(422);
    }
}
