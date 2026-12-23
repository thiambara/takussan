<?php

namespace Tests\Feature\Api\Admin;

use App\Models\ConversationReport;
use App\Models\Enums\PlatformProfileLevel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Support\FilsSignales;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3051 (AC9 ; ADR-0047, ADR-0142 § 5) — la file des signalements de conversation et sa décision
 * sont au seul `super_admin` : aucune des deux routes ne déclare de geste `platform.*`, et `support`
 * comme `viewer` reçoivent 403. Un participant non plus ne lit ni ne décide rien.
 */
class ConversationReportAccessTest extends ApiTestCase
{
    use FilsSignales;
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_ac9_support_and_viewer_neither_read_nor_handle(): void
    {
        $this->poserLAgence();
        $fil = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($fil, $this->cliente);

        foreach ([PlatformProfileLevel::Support, PlatformProfileLevel::Viewer] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->getJson('/api/admin/conversation-reports')->assertForbidden();
            $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])
                ->assertForbidden();
        }

        $this->actingAsApi($this->cliente);
        $this->getJson('/api/admin/conversation-reports')->assertForbidden();
        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])
            ->assertForbidden();

        $this->assertSame(1, ConversationReport::query()->open()->count());

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->getJson('/api/admin/conversation-reports')->assertOk();
        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])->assertOk();
    }
}
