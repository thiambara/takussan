<?php

namespace Tests\Feature\Api\Admin;

use App\Models\ConversationReport;
use App\Models\Enums\ConversationType;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\FilsSignales;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03) — la décision sur un fil signalé : elle ferme
 * tous ses signalements ouverts d'une issue DÉCLARÉE, ne se joue qu'une fois (409), exige un motif
 * hors « sans suite », n'exécute rien ; un signalement neuf rouvre le fil.
 */
class ConversationReportHandleTest extends ApiTestCase
{
    use FilsSignales;
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->poserLAgence();
    }

    public function test_ac4_dismissing_closes_every_open_report_then_409(): void
    {
        $fil = $this->fil([$this->cliente, $this->agente]);
        $a = $this->signaler($fil, $this->cliente);
        $b = $this->signaler($fil, $this->agente, 'spam');
        $operateur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $operateur->forceFill(['first_name' => 'Awa', 'last_name' => 'Sarr'])->save();

        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])
            ->assertOk()
            ->assertJsonPath('data.conversation.id', $fil->id)
            ->assertJsonPath('data.status', 'handled')
            ->assertJsonPath('data.handled.outcome', 'dismissed')
            ->assertJsonPath('data.handled.note', null)
            ->assertJsonPath('data.handled.by.name', 'Awa Sarr');

        foreach ([$a, $b] as $report) {
            $report->refresh();
            $this->assertNotNull($report->handled_at);
            $this->assertSame('dismissed', $report->outcome);
            $this->assertSame($operateur->id, $report->handled_by_id);
        }

        $this->getJson('/api/admin/conversation-reports?filter[status]=handled')->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.handled.by.name', 'Awa Sarr');
        $this->getJson('/api/admin/conversation-reports')->assertOk()->assertJsonPath('meta.total', 0);

        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])
            ->assertStatus(409)
            ->assertJsonPath('code', 'conversation_report.already_handled');

        $journal = Activity::query()->where('event', 'conversation_reports_handled')->sole();
        $this->assertSame('Admin', $journal->log_name);
        $this->assertSame($fil->id, $journal->properties['conversation_id']);
        $this->assertEqualsCanonicalizing([$a->id, $b->id], $journal->properties['report_ids']);
        $this->assertSame('dismissed', $journal->properties['outcome']);
    }

    public function test_ac5_a_declared_outcome_needs_a_note_and_executes_nothing(): void
    {
        Notification::fake();
        $fil = $this->fil([$this->cliente, $this->agente]);
        $this->signaler($fil, $this->cliente);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $avant = User::query()->orderBy('id')->get()->map(fn (User $u) => [$u->id, $u->getRawOriginal('status'), $u->deleted_at, $u->deletion_requested_at])->all();
        $messages = $fil->messages()->count();

        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'account_blocked'])
            ->assertUnprocessable()->assertJsonValidationErrors('note');
        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'banned', 'note' => 'x'])
            ->assertUnprocessable()->assertJsonValidationErrors('outcome');
        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'account_blocked', 'note' => str_repeat('a', 1001)])
            ->assertUnprocessable()->assertJsonValidationErrors('note');
        $this->assertSame(1, ConversationReport::query()->open()->count());

        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", [
            'outcome' => 'account_blocked', 'note' => 'Compte bloqué depuis sa fiche après relecture.',
        ])->assertOk()
            ->assertJsonPath('data.handled.outcome', 'account_blocked')
            ->assertJsonPath('data.handled.note', 'Compte bloqué depuis sa fiche après relecture.');

        // La décision DÉCLARE : aucun compte n'a changé, aucun message, aucune notification, le fil reste ouvert.
        $this->assertSame($avant, User::query()->orderBy('id')->get()->map(fn (User $u) => [$u->id, $u->getRawOriginal('status'), $u->deleted_at, $u->deletion_requested_at])->all());
        $this->assertSame($messages, $fil->messages()->count());
        $this->assertSame($fil->status, $fil->fresh()->status);
        $this->assertFalse($fil->fresh()->trashed());
        Notification::assertNothingSent();
    }

    public function test_ac6_a_new_report_reopens_a_handled_thread(): void
    {
        $tiers = User::factory()->create(['first_name' => 'Ousmane', 'last_name' => 'Fall']);
        $fil = $this->fil([$this->cliente, $this->agente, $tiers], ConversationType::Group);
        $a = $this->signaler($fil, $this->cliente);
        $b = $this->signaler($fil, $this->agente);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])->assertOk();

        $this->signaler($fil, $tiers, 'fraud');

        $this->getJson('/api/admin/conversation-reports')->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.status', 'open')
            ->assertJsonPath('data.0.reports_count', 3)
            ->assertJsonPath('data.0.reports.0.outcome', 'dismissed')
            ->assertJsonPath('data.0.reports.1.outcome', 'dismissed')
            ->assertJsonPath('data.0.reports.2.outcome', null);
        $this->assertSame('dismissed', $a->refresh()->outcome);
        $this->assertSame('dismissed', $b->refresh()->outcome);

        // La décision suivante ne ferme que l'ouvert.
        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", [
            'outcome' => 'agency_notified', 'note' => 'Agence prévenue par téléphone.',
        ])->assertOk()->assertJsonPath('data.handled.outcome', 'agency_notified');
        $this->assertSame('dismissed', $a->refresh()->outcome);
    }

    public function test_an_unreported_thread_has_nothing_to_handle(): void
    {
        $fil = $this->fil([$this->cliente, $this->agente]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", ['outcome' => 'dismissed'])
            ->assertStatus(409)->assertJsonPath('code', 'conversation_report.already_handled');
    }
}
