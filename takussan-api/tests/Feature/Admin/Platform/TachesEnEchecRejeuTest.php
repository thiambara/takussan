<?php

namespace Tests\Feature\Admin\Platform;

use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\Notifications\SendNotificationDigestJob;
use App\Jobs\RecordQueueHeartbeat;
use App\Models\Enums\PlatformProfileLevel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3071 (audit 13, décision 3a) — les tâches en échec se lisent en mots (`job` : type, nom, domaine, sûreté du
 * rejeu ; `exception_first_line` sans chemin), se regroupent par type, et le rejeu d'une tâche non sûre (`unsafe`, ou
 * hors catalogue : `unknown`) est refusé sans `force` ; tout rejouer ne les emporte jamais.
 */
class TachesEnEchecRejeuTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
    }

    /** AC5 — deux groupes, le plus récent d'abord ; `filter[queue]` réduit ; la première ligne sans chemin. */
    public function test_les_echecs_se_groupent_par_type(): void
    {
        $this->echec(ApplyLateFeesJob::class, 'payments', '2026-12-03 10:00:00');
        $dernier = $this->echec(ApplyLateFeesJob::class, 'payments', '2026-12-03 12:00:00');
        $this->echec(SendNotificationDigestJob::class, 'notifications', '2026-12-03 11:00:00');

        $reponse = $this->getJson('/api/admin/jobs/failed/groups')->assertOk()
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('meta.types', 2)
            ->assertJsonPath('meta.oldest_failed_at', '2026-12-03T10:00:00+00:00')
            ->assertJsonPath('data.0.type', ApplyLateFeesJob::class)
            ->assertJsonPath('data.0.key', 'lease_late_fees')
            ->assertJsonPath('data.0.domain', 'leases')
            ->assertJsonPath('data.0.replay', 'unsafe')
            ->assertJsonPath('data.0.count', 2)
            ->assertJsonPath('data.0.queues', ['payments'])
            ->assertJsonPath('data.0.first_failed_at', '2026-12-03T10:00:00+00:00')
            ->assertJsonPath('data.0.last_failed_at', '2026-12-03T12:00:00+00:00')
            ->assertJsonPath('data.0.latest_ids.0', $dernier)
            ->assertJsonPath('data.0.exception_first_line', 'RuntimeException: Échéance introuvable')
            ->assertJsonPath('data.1.type', SendNotificationDigestJob::class);
        $this->assertStringNotContainsString('.php', (string) json_encode($reponse->json('data')));

        $this->getJson('/api/admin/jobs/failed/groups?filter[queue]=notifications')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.type', SendNotificationDigestJob::class)
            ->assertJsonPath('data.0.replay', 'unsafe');
    }

    /** La liste et le détail portent `job` et `exception_first_line` ; un payload illisible rend `unknown`, pas 500. */
    public function test_la_liste_et_le_detail_disent_la_tache_en_mots(): void
    {
        $id = $this->echec(RecordQueueHeartbeat::class, 'default', '2026-12-03 10:00:00');
        DB::table('failed_jobs')->insert([
            'uuid' => (string) Str::uuid(), 'connection' => 'database', 'queue' => 'default',
            'payload' => str_repeat('x', 1500), 'exception' => 'boom', 'failed_at' => now(),
        ]);

        $this->getJson('/api/admin/jobs/failed')->assertOk()
            ->assertJsonPath('data.0.job', ['type' => null, 'key' => null, 'domain' => null, 'replay' => 'unknown'])
            ->assertJsonPath('data.1.job.key', 'queue_heartbeat')
            ->assertJsonPath('data.1.job.replay', 'safe')
            ->assertJsonPath('data.1.exception_first_line', 'RuntimeException: Échéance introuvable');

        $this->getJson("/api/admin/jobs/failed/{$id}")->assertOk()
            ->assertJsonPath('data.job.type', RecordQueueHeartbeat::class);
    }

    /** AC6 — 409 sans `force`, la ligne reste ; avec `force`, rejouée (elle quitte `failed_jobs` pour `jobs`), journalisé. */
    public function test_le_rejeu_d_une_tache_non_sure_exige_force(): void
    {
        $id = $this->echec(ApplyLateFeesJob::class, 'payments', '2026-12-03 10:00:00');

        $this->postJson("/api/admin/jobs/failed/{$id}/retry")
            ->assertStatus(409)->assertJsonPath('code', 'failed_job.replay_unsafe');
        $this->assertTrue(DB::table('failed_jobs')->where('id', $id)->exists());
        $this->assertSame(0, DB::table('jobs')->count());

        $this->postJson("/api/admin/jobs/failed/{$id}/retry", ['force' => true])
            ->assertOk()->assertJsonPath('data.retried', true);
        $this->assertFalse(DB::table('failed_jobs')->where('id', $id)->exists());
        $this->assertSame(1, DB::table('jobs')->where('queue', 'payments')->count());

        $journal = Activity::query()->where('event', 'super_admin_job_retried')->sole();
        $this->assertTrue($journal->properties['force']);
        $this->assertSame('unsafe', $journal->properties['replay']);
    }

    /** Une tâche sûre se rejoue sans `force` — et réellement (l'UUID, pas l'identifiant, pour `database-uuids`). */
    public function test_une_tache_sure_se_rejoue_sans_force(): void
    {
        $id = $this->echec(RecordQueueHeartbeat::class, 'default', '2026-12-03 10:00:00');

        $this->postJson("/api/admin/jobs/failed/{$id}/retry")->assertOk();
        $this->assertFalse(DB::table('failed_jobs')->where('id', $id)->exists());
        $this->assertSame(1, DB::table('jobs')->count());
    }

    /** AC4 — une classe hors catalogue : 409 sans `force`, jamais emportée par `retry-all`. */
    public function test_une_tache_hors_catalogue_se_traite_comme_non_sure(): void
    {
        $id = $this->echec('Vendor\\Package\\SomeJob', 'default', '2026-12-03 10:00:00');

        $this->postJson("/api/admin/jobs/failed/{$id}/retry")->assertStatus(409)->assertJsonPath('code', 'failed_job.replay_unsafe');
        $this->postJson('/api/admin/jobs/failed/retry-all')->assertOk()
            ->assertJsonPath('data', ['retried' => 0, 'skipped_unsafe' => 1]);
        $this->assertTrue(DB::table('failed_jobs')->where('id', $id)->exists());
    }

    /** AC6 — tout rejouer : 2 non sûres + 1 sûre → `{retried: 1, skipped_unsafe: 2}` ; les non sûres restent. */
    public function test_tout_rejouer_saute_les_taches_non_sures(): void
    {
        $this->echec(ApplyLateFeesJob::class, 'payments', '2026-12-03 10:00:00');
        $this->echec(SendNotificationDigestJob::class, 'notifications', '2026-12-03 10:01:00');
        $sure = $this->echec(RecordQueueHeartbeat::class, 'default', '2026-12-03 10:02:00');

        $this->postJson('/api/admin/jobs/failed/retry-all')->assertOk()
            ->assertJsonPath('data', ['retried' => 1, 'skipped_unsafe' => 2]);

        $this->assertFalse(DB::table('failed_jobs')->where('id', $sure)->exists());
        $this->assertSame(2, DB::table('failed_jobs')->count());
        $this->assertSame(1, DB::table('jobs')->count());
    }

    public function test_les_groupes_sont_au_seul_super_admin(): void
    {
        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->getJson('/api/admin/jobs/failed/groups')->assertForbidden()->assertJsonPath('code', 'auth.super_admin_required');
        }
    }

    private function echec(string $type, string $queue, string $failedAt): int
    {
        return DB::table('failed_jobs')->insertGetId([
            'uuid' => (string) Str::uuid(),
            'connection' => 'database',
            'queue' => $queue,
            'payload' => json_encode(['uuid' => (string) Str::uuid(), 'displayName' => $type, 'job' => 'Illuminate\\Queue\\CallQueuedHandler@call', 'attempts' => 3, 'data' => ['commandName' => $type]]),
            'exception' => "RuntimeException: Échéance introuvable in /var/www/html/app/Jobs/Lease/ApplyLateFeesJob.php:42\nStack trace:\n#0 /var/www/html/vendor/laravel/framework/src/Illuminate/Container/BoundMethod.php(36): handle()",
            'failed_at' => $failedAt,
        ]);
    }
}
