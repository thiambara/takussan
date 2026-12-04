<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\AlertRule;
use App\Models\AlertTrigger;
use App\Services\Admin\HealthcheckService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/**
 * TCK-3034 (ADR-0142 § 7) — une alerte d'ÉTAT se règle seule : `alerts:evaluate` résout son déclenchement ouvert
 * à la sortie de l'état (`auto`), et un changement de signature pendant l'état remplace l'ancien (`superseded`).
 * Une alerte qui n'est pas d'état ne se résout jamais seule.
 */
class OperationalAlertResolutionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        foreach (['ops_failed_jobs_spike', 'ops_health_degraded', 'ops_critical_job_failed'] as $event) {
            AlertRule::create(['event' => $event, 'channels_json' => ['email'], 'recipients_json' => ['emails' => ['ops@example.test']], 'is_active' => true]);
        }
    }

    /** AC3 — la rafale s'ouvre à 25 échecs, se règle seule à 3 ; une alerte de job critique reste à voir. */
    public function test_la_rafale_se_regle_seule_quand_elle_retombe(): void
    {
        activity('Ops')->event('ops_critical_job_failed')->withProperties(['job' => 'ApplyLateFeesJob'])->log('ops_critical_job_failed');
        $this->sante('ok', []);

        $this->echecs(25);
        $this->evaluer();
        $rafale = AlertTrigger::query()->where('event', 'ops_failed_jobs_spike')->sole();
        $this->assertNull($rafale->resolved_at);

        DB::table('failed_jobs')->delete();
        $this->echecs(3);
        $this->evaluer();

        $rafale->refresh();
        $this->assertNotNull($rafale->resolved_at);
        $this->assertSame(AlertTrigger::RESOLUTION_AUTO, $rafale->resolution);
        $this->assertSame(AlertTrigger::STATE_RESOLVED, $rafale->state());
        $this->assertSame(AlertTrigger::STATE_TO_SEE, AlertTrigger::query()->where('event', 'ops_critical_job_failed')->sole()->state());

        // Même sortie après un cache vidé : la résolution ne dépend pas de l'état gardé.
        $this->echecs(25);
        $this->evaluer();
        Cache::forget('alerts:ops-state:ops_failed_jobs_spike');
        DB::table('failed_jobs')->delete();
        $this->evaluer();
        $this->assertSame(0, AlertTrigger::query()->where('event', 'ops_failed_jobs_spike')->whereNull('resolved_at')->count());
        $this->assertSame(AlertTrigger::STATE_TO_SEE, AlertTrigger::query()->where('event', 'ops_critical_job_failed')->sole()->state());
    }

    /** AC4 — une sonde de plus en échec remplace le déclenchement ouvert ; un cache vidé n'en ouvre pas un second. */
    public function test_un_changement_de_signature_remplace_le_declenchement(): void
    {
        $this->sante('degraded', ['sms' => 'degraded']);
        $this->sante('degraded', ['sms' => 'degraded', 'mail' => 'degraded']);

        $declenchements = AlertTrigger::query()->where('event', 'ops_health_degraded')->orderBy('id')->get();
        $this->assertCount(2, $declenchements);
        $this->assertSame(AlertTrigger::RESOLUTION_SUPERSEDED, $declenchements[0]->resolution);
        $this->assertNull($declenchements[1]->resolved_at);
        $this->assertEquals(['status' => 'degraded', 'failing' => ['mail' => 'degraded', 'sms' => 'degraded']], $declenchements[1]->detail);

        Cache::forget('alerts:ops-state:ops_health_degraded');
        $this->sante('degraded', ['sms' => 'degraded', 'mail' => 'degraded']);

        $this->assertSame(3, AlertTrigger::query()->where('event', 'ops_health_degraded')->count());
        $this->assertSame(1, AlertTrigger::query()->where('event', 'ops_health_degraded')->whereNull('resolved_at')->count());
    }

    /** @param  array<string,string>  $failing */
    private function sante(string $status, array $failing): void
    {
        $snapshot = ['status' => $status, 'queue' => ['status' => 'ok'], 'workers' => ['status' => 'ok']];
        foreach ($failing as $sonde => $niveau) {
            $snapshot[$sonde] = ['status' => $niveau];
        }
        Cache::put(HealthcheckService::SNAPSHOT_KEY, $snapshot, 600);

        $this->evaluer();
    }

    private function evaluer(): void
    {
        $this->artisan('alerts:evaluate')->assertSuccessful();
    }

    private function echecs(int $combien): void
    {
        $lignes = [];
        for ($i = 0; $i < $combien; $i++) {
            $lignes[] = ['uuid' => (string) str()->uuid(), 'connection' => 'database', 'queue' => 'default', 'payload' => '{}', 'exception' => 'x', 'failed_at' => now()];
        }
        DB::table('failed_jobs')->insert($lignes);
    }
}
