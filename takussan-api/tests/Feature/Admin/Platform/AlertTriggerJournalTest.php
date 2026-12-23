<?php

namespace Tests\Feature\Admin\Platform;

use App\Jobs\SendAdminAlert;
use App\Models\Agency;
use App\Models\AlertDelivery;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/**
 * TCK-3034 (ADR-0142 § 7) — un déclenchement s'écrit pour une activité alertable qui trouve une règle active, avec
 * une ligne d'envoi par (règle, canal, destinataire) ; sa lecture ne rend que la liste blanche de l'événement.
 */
class AlertTriggerJournalTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
    }

    /** AC1 — deux règles (e-mail vers deux adresses ; Slack) : un déclenchement, trois lignes. */
    public function test_un_declenchement_et_une_ligne_par_destinataire(): void
    {
        $courriel = $this->regle(['email'], ['emails' => ['a@example.test', 'b@example.test']]);
        $slack = $this->regle(['slack'], ['webhooks' => ['https://hooks.slack.com/services/T/B/x']]);

        $this->suspendre();

        $declenchement = AlertTrigger::query()->sole();
        $this->assertSame('super_admin_agency_suspended', $declenchement->event);
        $this->assertSame(Agency::class, $declenchement->subject_type);
        $this->assertSame(3, AlertDelivery::query()->count());
        $this->assertSame(2, AlertDelivery::query()->where('alert_rule_id', $courriel->id)->where('channel', 'email')->count());
        $this->assertSame('hooks.slack.com', AlertDelivery::query()->where('alert_rule_id', $slack->id)->sole()->recipient_label);
        $this->assertSame(3, AlertDelivery::query()->where('status', AlertDelivery::STATUS_PENDING)->count());
        Queue::assertPushed(SendAdminAlert::class, 2);
        Queue::assertPushed(SendAdminAlert::class, fn (SendAdminAlert $job) => $job->triggerId === $declenchement->id);
    }

    /** AC1 — sans règle active, rien ; « Tester » n'écrit rien non plus. */
    public function test_ni_sans_regle_active_ni_au_test(): void
    {
        $regle = $this->regle(['email'], ['emails' => ['a@example.test']], false);
        $this->suspendre();
        $this->assertSame(0, AlertTrigger::query()->count());

        $regle->update(['is_active' => true]);
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/alert-rules/{$regle->id}/test")->assertOk();

        $this->assertSame(0, AlertTrigger::query()->count());
        $this->assertSame(0, AlertDelivery::query()->count());
        Queue::assertPushed(SendAdminAlert::class, fn (SendAdminAlert $job) => $job->test && $job->triggerId === null);
    }

    /**
     * L'écriture du journal ne retient jamais l'alerte : une erreur SQL y est isolée dans son point de sauvegarde
     * (la transaction de l'appelant reste utilisable), journalisée sous sa forme sûre, et l'alerte part sans journal.
     */
    public function test_un_journal_en_echec_ne_retient_ni_l_alerte_ni_la_transaction(): void
    {
        $this->regle(['email'], ['emails' => ['a@example.test']]);
        AlertTrigger::creating(function (): void {
            DB::statement('select 1/0');
        });

        DB::transaction(function (): void {
            $this->suspendre();
            $this->assertGreaterThanOrEqual(1, Agency::query()->count(), 'La transaction de l\'appelant reste utilisable.');
        });

        $this->assertSame(0, AlertTrigger::query()->count());
        Queue::assertPushed(SendAdminAlert::class, fn (SendAdminAlert $job) => $job->triggerId === null && ! $job->test);
    }

    /** AC7 — le motif d'une impersonation n'est pas lu ; l'opérateur et la personne sont nommés. */
    public function test_l_impersonation_nomme_les_personnes_et_tait_le_motif(): void
    {
        $this->regle(['email'], ['emails' => ['a@example.test']], true, 'super_admin_impersonation_started');
        $operateur = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Opératrice']);
        $cible = User::factory()->create(['first_name' => 'Moussa', 'last_name' => 'Cible']);

        activity('User')->performedOn($cible)->causedBy($operateur)
            ->withProperties(['session_id' => 7, 'reason' => 'MOTIF-CONFIDENTIEL', 'expires_at' => '2026-12-03T10:00:00+00:00'])
            ->event('super_admin_impersonation_started')->log('super_admin_impersonation_started');

        $this->actingAsRole('super_admin');
        $ligne = $this->getJson('/api/admin/alert-triggers?include=deliveries,acknowledgedBy')->assertOk()->json('data.0');

        $this->assertStringNotContainsString('MOTIF-CONFIDENTIEL', json_encode($ligne));
        $this->assertEquals(['session_id' => 7, 'expires_at' => '2026-12-03T10:00:00+00:00'], $ligne['detail']);
        $this->assertSame(['id' => $operateur->id, 'name' => 'Awa Opératrice'], $ligne['actor']);
        $this->assertSame(['type' => 'user', 'id' => $cible->id, 'label' => 'Moussa Cible'], $ligne['subject']);
        $this->assertSame('securite', $ligne['family']);
        $this->assertSame('to_see', $ligne['state']);
        $this->assertFalse($ligne['is_state']);
        $this->assertSame([['channel' => 'email', 'recipient_label' => 'a@example.test', 'status' => 'pending', 'error_code' => null, 'sent_at' => null]], $ligne['deliveries']);
    }

    /** AC7 — une rafale garde `failed_jobs_1h` et `threshold`, sans auteur, même écrite pendant une requête. */
    public function test_la_rafale_garde_son_detail_sans_auteur(): void
    {
        $this->regle(['email'], ['emails' => ['a@example.test']], true, 'ops_failed_jobs_spike');
        $this->actingAsRole('super_admin');

        activity('Ops')->event('ops_failed_jobs_spike')
            ->withProperties(['failed_jobs_1h' => 25, 'threshold' => 20, 'autre' => 'x'])
            ->log('ops_failed_jobs_spike');

        $ligne = $this->getJson('/api/admin/alert-triggers')->assertOk()->json('data.0');

        $this->assertEquals(['failed_jobs_1h' => 25, 'threshold' => 20], $ligne['detail']);
        $this->assertNull($ligne['actor']);
        $this->assertNull($ligne['subject']);
        $this->assertSame('exploitation', $ligne['family']);
        $this->assertTrue($ligne['is_state']);
        $this->assertArrayNotHasKey('deliveries', $ligne, 'Les envois ne sortent que sur include=deliveries.');
    }

    /** AC10 — 180 jours de journal : un déclenchement de 181 jours est purgé avec ses envois, un de 179 reste. */
    public function test_le_journal_se_purge_apres_180_jours(): void
    {
        $vieux = AlertTrigger::factory()->create(['triggered_at' => now()->subDays(181)]);
        AlertDelivery::factory()->create(['alert_trigger_id' => $vieux->id]);
        $recent = AlertTrigger::factory()->create(['triggered_at' => now()->subDays(179)]);

        $this->artisan('model:prune', ['--model' => [AlertTrigger::class]])->assertSuccessful();

        $this->assertSame([$recent->id], AlertTrigger::query()->pluck('id')->all());
        $this->assertSame(0, AlertDelivery::query()->count());
    }

    private function regle(array $canaux, array $destinataires, bool $active = true, string $event = 'super_admin_agency_suspended'): AlertRule
    {
        return AlertRule::create([
            'event' => $event,
            'channels_json' => $canaux,
            'recipients_json' => $destinataires,
            'is_active' => $active,
        ]);
    }

    private function suspendre(): void
    {
        $agence = Agency::factory()->create();
        activity('Agency')->performedOn($agence)
            ->withProperties(['old_status' => 'active', 'new_status' => 'suspended', 'reason' => 'motif'])
            ->event('super_admin_agency_suspended')->log('super_admin_agency_suspended');
    }
}
