<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\ConversationReport;
use App\Models\Enums\ConversationType;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Property;
use App\Models\User;
use App\Services\Admin\ConversationReportThreads;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Support\FilsSignales;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03) — la file des signalements de conversation, un
 * FIL par ligne : regroupement, participants à rôle codé, agence et bien du fil, états, filtres, tri,
 * antécédents des personnes visées.
 */
class ConversationReportThreadsTest extends ApiTestCase
{
    use FilsSignales;
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->poserLAgence();
    }

    public function test_ac1_two_reports_on_a_direct_thread_make_one_row(): void
    {
        $fil = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($fil, $this->cliente, 'harassment', 'Insultes répétées', now()->subHours(2));
        $this->signaler($fil, $this->agente, 'spam', null, now()->subHour());
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $r = $this->getJson('/api/admin/conversation-reports')->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.counts.open', 1)
            ->assertJsonPath('meta.counts.handled', 0)
            ->assertJsonPath('data.0.conversation.id', $fil->id)
            ->assertJsonPath('data.0.conversation.type', 'direct')
            ->assertJsonPath('data.0.conversation.participants_count', 2)
            ->assertJsonPath('data.0.conversation.agency.name', 'Agence Teranga')
            ->assertJsonPath('data.0.conversation.property.title', 'Villa des Almadies')
            ->assertJsonPath('data.0.conversation.lease', null)
            ->assertJsonPath('data.0.reports_count', 2)
            ->assertJsonPath('data.0.status', 'open')
            ->assertJsonPath('data.0.handled', null)
            ->assertJsonPath('data.0.reports.0.reporter.name', 'Aïssatou Ba')
            ->assertJsonPath('data.0.reports.0.reason', 'harassment')
            ->assertJsonPath('data.0.reports.0.comment', 'Insultes répétées')
            ->assertJsonPath('data.0.reports.1.reason', 'spam');

        $roles = collect($r->json('data.0.participants'))->keyBy('id');
        $this->assertCount(2, $roles);
        $this->assertSame(['role' => 'client', 'agency_name' => null], collect($roles[$this->cliente->id])->only(['role', 'agency_name'])->all());
        $this->assertSame(['role' => 'agent', 'agency_name' => 'Agence Teranga'], collect($roles[$this->agente->id])->only(['role', 'agency_name'])->all());
        $this->assertSame(1, app(ConversationReportThreads::class)->openCount());
    }

    public function test_handled_threads_are_listed_apart(): void
    {
        $ouvert = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($ouvert, $this->cliente);
        $traite = $this->fil([$this->cliente, User::factory()->create()]);
        $this->signaler($traite, $this->cliente)->forceFill(['handled_at' => now(), 'outcome' => 'dismissed'])->save();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->getJson('/api/admin/conversation-reports')->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.conversation.id', $ouvert->id)
            ->assertJsonPath('meta.counts.open', 1)->assertJsonPath('meta.counts.handled', 1);
        $this->getJson('/api/admin/conversation-reports?filter[status]=handled')->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.conversation.id', $traite->id)
            ->assertJsonPath('data.0.status', 'handled')
            ->assertJsonPath('data.0.handled.outcome', 'dismissed');
    }

    public function test_ac8_reason_filter_and_oldest_open_first(): void
    {
        $recent = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($recent, $this->cliente, 'harassment', null, now()->subHour());
        $ancien = $this->fil([$this->cliente, User::factory()->create()]);
        $this->signaler($ancien, $this->cliente, 'harassment', null, now()->subDays(3));
        $spam = $this->fil([$this->agente, User::factory()->create()]);
        $this->signaler($spam, $this->agente, 'spam', null, now()->subDays(5));
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        // Tri par défaut : le plus ancien signalement ouvert d'abord.
        $this->assertSame(
            [$spam->id, $ancien->id, $recent->id],
            collect($this->getJson('/api/admin/conversation-reports')->assertOk()->json('data'))->pluck('conversation.id')->all(),
        );
        $this->assertSame(
            [$recent->id, $ancien->id, $spam->id],
            collect($this->getJson('/api/admin/conversation-reports?sort=-latest')->assertOk()->json('data'))->pluck('conversation.id')->all(),
        );
        $this->assertSame(
            [$ancien->id, $recent->id],
            collect($this->getJson('/api/admin/conversation-reports?filter[reason]=harassment')->assertOk()->json('data'))->pluck('conversation.id')->all(),
        );
        $this->getJson('/api/admin/conversation-reports?filter[reason]=menace')->assertUnprocessable();
    }

    public function test_agency_filter_reads_the_thread_agency(): void
    {
        $ici = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($ici, $this->cliente);
        $ailleurs = $this->fil([$this->cliente, User::factory()->create()], ConversationType::Direct, [
            'property_id' => Property::factory()->create(['agency_id' => Agency::factory()->create()->id])->id,
        ]);
        $this->signaler($ailleurs, $this->cliente);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->getJson("/api/admin/conversation-reports?filter[agency_id]={$this->agence->id}")->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.conversation.id', $ici->id);
    }

    public function test_ac7_prior_lists_other_reported_threads_of_the_targeted_person_within_90_days(): void
    {
        // Le fil jugé : la cliente signale l'agente.
        $fil = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($fil, $this->cliente);

        // Il y a 20 jours, un autre client a signalé l'agente : traité « sans suite ».
        $autre = User::factory()->create(['first_name' => 'Moussa', 'last_name' => 'Ndiaye']);
        $avant = $this->fil([$autre, $this->agente]);
        $this->signaler($avant, $autre, 'spam', null, now()->subDays(20))
            ->forceFill(['handled_at' => now()->subDays(19), 'outcome' => ConversationReport::OUTCOME_DISMISSED])->save();

        // Il y a 120 jours : hors fenêtre.
        $vieux = $this->fil([User::factory()->create(), $this->agente]);
        $this->signaler($vieux, $vieux->participants()->where('users.id', '!=', $this->agente->id)->first(), 'spam', null, now()->subDays(120));

        // Un fil où l'agente est la SIGNALANTE : elle n'y est pas visée.
        $sien = $this->fil([$this->agente, User::factory()->create()]);
        $this->signaler($sien, $this->agente, 'fraud', null, now()->subDays(2));

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $rows = collect($this->getJson('/api/admin/conversation-reports?per_page=50')->assertOk()->json('data'))->keyBy('conversation.id');
        $prior = $rows[$fil->id]['prior'];

        $this->assertCount(1, $prior);
        $this->assertSame($this->agente->id, $prior[0]['user_id']);
        $this->assertSame('Fatou Diop', $prior[0]['name']);
        $this->assertSame($avant->id, $prior[0]['conversation_id']);
        $this->assertSame('dismissed', $prior[0]['outcome']);
    }
}
