<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3053 (AC7) — l'archivage en lot de la console : un motif exigé, 50 biens au plus, un résultat par bien (un refus
 * n'annule pas les autres), un journal motivé par bien archivé ; `super_admin` seul.
 */
class AdminPropertyBulkArchiveTest extends ApiTestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_one_result_per_listing_and_a_reasoned_log(): void
    {
        $a = Property::factory()->published()->create();
        $b = Property::factory()->published()->create();
        $already = Property::factory()->create(['status' => PropertyStatus::Archived]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $results = $this->postJson('/api/admin/properties/bulk-archive', ['ids' => [$a->id, $already->id, $b->id], 'reason' => 'Demande de l’agence'])
            ->assertOk()->assertJsonPath('meta.archived', 2)->json('data');

        $this->assertSame([
            ['id' => $a->id, 'ok' => true, 'code' => null],
            ['id' => $already->id, 'ok' => false, 'code' => 'property.already_archived'],
            ['id' => $b->id, 'ok' => true, 'code' => null],
        ], $results);
        $this->assertSame(PropertyStatus::Archived, $a->refresh()->status);
        $this->assertSame(PropertyStatus::Archived, $b->refresh()->status);
        $logs = Activity::query()->where('event', 'property.archived_bulk')->get();
        $this->assertCount(2, $logs);
        $this->assertSame('Demande de l’agence', $logs->first()->properties['reason']);
    }

    public function test_the_reason_is_required_and_the_batch_is_bounded(): void
    {
        $property = Property::factory()->published()->create();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson('/api/admin/properties/bulk-archive', ['ids' => [$property->id]])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson('/api/admin/properties/bulk-archive', ['ids' => range(1, 51), 'reason' => 'x'])->assertUnprocessable()->assertJsonValidationErrors('ids');
        $this->assertSame(PropertyStatus::Available, $property->refresh()->status);
    }

    public function test_support_is_refused(): void
    {
        $property = Property::factory()->published()->create();
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->postJson('/api/admin/properties/bulk-archive', ['ids' => [$property->id], 'reason' => 'x'])->assertForbidden();
        $this->assertSame(PropertyStatus::Available, $property->refresh()->status);
    }
}
