<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3050 (AC9) — le `support` LIT les dossiers ; il ne prend, ne rend ni ne décide rien, sur une
 * clé de source comme sur une clé de dossier.
 */
class ModerationSupportReadOnlyTest extends ApiTestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_support_reads_dossiers_and_decides_nothing(): void
    {
        $property = Property::factory()->create([
            'agency_id' => Agency::factory()->create()->id,
            'status' => PropertyStatus::PendingReview,
            'submitted_at' => now()->subDay(),
        ]);
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->getJson('/api/admin/moderation/dossiers')->assertOk()->assertJsonPath('meta.total', 1);

        foreach (["property:{$property->id}", "subject:property:{$property->id}"] as $key) {
            $this->postJson("/api/admin/moderation/{$key}/claim")->assertForbidden();
            $this->deleteJson("/api/admin/moderation/{$key}/claim")->assertForbidden();
            $this->postJson("/api/admin/moderation/{$key}/decide", ['decision' => 'approve'])->assertForbidden();
            $this->postJson('/api/admin/moderation/decide-batch', ['ids' => [$key], 'decision' => 'approve'])->assertForbidden();
        }

        $this->assertSame(PropertyStatus::PendingReview, $property->refresh()->status);
    }
}
