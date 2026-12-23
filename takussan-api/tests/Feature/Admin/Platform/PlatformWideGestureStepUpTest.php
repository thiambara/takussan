<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\MaintenanceWindow;
use App\Models\Plan;
use App\Models\User;
use App\Services\Auth\SessionTokenIssuer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/**
 * TCK-3070 (audit 13, décision 6a) — le geste qui touche toute la plateforme passe sous step-up : fermer ou rouvrir
 * la plateforme (maintenance), rejouer ou effacer une tâche en échec, et (relevé de TCK-3045) changer l'abonnement,
 * la commission ou les quotas d'une agence. Avant lui, ces routes partaient sur la seule 2FA de session : un jeton
 * volé fermait Takussan au clic, alors que les réglages exigeaient déjà le TOTP.
 *
 * Chaque cas : un jeton à deux facteurs SANS step-up récent est refusé en 403 `two_factor_step_up_required` sans
 * rien écrire ; après `POST auth/two-factor/step-up` sur le même jeton, le geste passe.
 */
class PlatformWideGestureStepUpTest extends TestCase
{
    use RefreshDatabase;

    private User $super;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ThrottleRequests::class);

        $this->super = User::factory()->create([
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        $this->materializeRoleProfile($this->super, 'super_admin');
    }

    /** @return array<string, array{string}> */
    public static function gestes(): array
    {
        return [
            'programmer une maintenance' => ['maintenance.store'],
            'annuler la maintenance' => ['maintenance.destroy'],
            'rejouer une tâche' => ['jobs.retry'],
            'tout rejouer' => ['jobs.retryAll'],
            'effacer une tâche' => ['jobs.destroy'],
            'assigner un abonnement' => ['subscription.store'],
            'clore un abonnement' => ['subscription.cancel'],
            'modifier les dérogations' => ['subscription.overrides'],
        ];
    }

    #[DataProvider('gestes')]
    public function test_sans_step_up_recent_le_geste_est_refuse_sans_rien_ecrire(string $geste): void
    {
        $etat = $this->preparer($geste);
        $jeton = $this->jeton();

        $this->jouer($geste, $jeton, $etat)
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required');

        $this->assertRienEcrit($geste, $etat);
    }

    #[DataProvider('gestes')]
    public function test_apres_le_step_up_le_meme_jeton_passe(string $geste): void
    {
        $etat = $this->preparer($geste);
        $jeton = $this->jeton();

        $this->stepUp($jeton)->assertOk();

        $reponse = $this->jouer($geste, $jeton, $etat);
        $this->assertTrue($reponse->isSuccessful(), "{$geste} : {$reponse->status()} ".$reponse->getContent());
    }

    /** @return array<string, mixed> */
    private function preparer(string $geste): array
    {
        if ($geste === 'maintenance.destroy') {
            $fenetre = MaintenanceWindow::create([
                'starts_at' => now()->addHour(),
                'ends_at' => now()->addHours(2),
                'mode' => 'down',
                'severity' => 'interruption',
                'messages' => ['fr' => 'Maintenance', 'en' => 'Maintenance', 'wo' => 'Maintenance'],
                'banner_lead_minutes' => 30,
            ]);

            return ['fenetre' => $fenetre->id];
        }

        if (str_starts_with($geste, 'jobs.')) {
            $id = DB::table('failed_jobs')->insertGetId([
                'uuid' => (string) Str::uuid(),
                'connection' => 'database',
                'queue' => 'default',
                'payload' => json_encode(['displayName' => 'App\\Jobs\\Inexistant', 'job' => 'Illuminate\\Queue\\CallQueuedHandler@call', 'data' => []]),
                'exception' => 'boom',
                'failed_at' => now(),
            ]);

            return ['job' => $id];
        }

        if (str_starts_with($geste, 'subscription.')) {
            $agence = Agency::factory()->create();
            $plan = Plan::query()->create([
                'code' => 'pro-3070',
                'label' => 'Pro',
                'monthly_price_xof' => 0,
                'platform_fee_pct' => 3,
                'trial_days' => 0,
                'limits' => ['max_agents' => 15, 'max_active_listings' => 50, 'max_branches' => 2],
                'is_active' => true,
                'sort_order' => 10,
            ]);
            $abonnement = AgencySubscription::query()->create([
                'agency_id' => $agence->id,
                'plan_id' => $plan->id,
                'status' => AgencySubscriptionStatus::Active,
                'current_period_start' => now()->subDays(3)->startOfSecond(),
                'current_period_end' => now()->addDays(27)->startOfSecond(),
                'platform_fee_pct_override' => 1,
            ]);

            return ['agence' => $agence->id, 'plan' => $plan->id, 'abonnement' => $abonnement->id];
        }

        return [];
    }

    /** @param  array<string, mixed>  $etat */
    private function jouer(string $geste, string $jeton, array $etat): TestResponse
    {
        $appel = $this->appel($jeton);

        return match ($geste) {
            'maintenance.store' => $appel->postJson('/api/admin/maintenance', [
                'starts_at' => now()->addMinutes(10)->toISOString(),
                'ends_at' => now()->addHour()->toISOString(),
                'mode' => 'down',
                'severity' => 'interruption',
                'messages' => ['fr' => 'Maintenance planifiée', 'en' => 'Scheduled maintenance'],
            ]),
            'maintenance.destroy' => $appel->deleteJson('/api/admin/maintenance'),
            'jobs.retry' => $appel->postJson("/api/admin/jobs/failed/{$etat['job']}/retry", ['force' => true]),
            'jobs.retryAll' => $appel->postJson('/api/admin/jobs/failed/retry-all'),
            'jobs.destroy' => $appel->deleteJson("/api/admin/jobs/failed/{$etat['job']}"),
            'subscription.store' => $appel->postJson("/api/admin/agencies/{$etat['agence']}/subscription", ['plan_id' => $etat['plan']]),
            'subscription.cancel' => $appel->postJson("/api/admin/agencies/{$etat['agence']}/subscription/cancel", ['reason' => 'Fin du contrat signé']),
            'subscription.overrides' => $appel->patchJson("/api/admin/agencies/{$etat['agence']}/subscription/overrides", ['platform_fee_pct' => 7]),
        };
    }

    /** @param  array<string, mixed>  $etat */
    private function assertRienEcrit(string $geste, array $etat): void
    {
        match (true) {
            $geste === 'maintenance.store' => $this->assertSame(0, MaintenanceWindow::query()->count()),
            $geste === 'maintenance.destroy' => $this->assertSame(1, MaintenanceWindow::query()->whereKey($etat['fenetre'])->count()),
            str_starts_with($geste, 'jobs.') => $this->assertTrue(DB::table('failed_jobs')->where('id', $etat['job'])->exists()),
            default => (function () use ($etat): void {
                $this->assertSame(1, AgencySubscription::query()->where('agency_id', $etat['agence'])->count());
                $abonnement = AgencySubscription::query()->findOrFail($etat['abonnement']);
                $this->assertNull($abonnement->ended_at);
                $this->assertSame(AgencySubscriptionStatus::Active, $abonnement->status);
                $this->assertEquals(1.0, (float) $abonnement->platform_fee_pct_override);
            })(),
        };
    }

    /**
     * Une session à DEUX facteurs dont la preuve date d'une heure : la console s'ouvre (`EnsureSuperAdmin`), le step-up
     * (10 min) est expiré. Un jeton sans preuve du tout serait refusé à l'entrée de la console, et le test ne dirait
     * rien du step-up.
     */
    private function jeton(): string
    {
        $emis = app(SessionTokenIssuer::class)->issue($this->super, 'test');
        $this->super->tokens()->latest('id')->firstOrFail()->forceFill(['two_factor_verified_at' => now()->subHour()])->save();

        return $emis['token'];
    }

    private function stepUp(string $jeton): TestResponse
    {
        Cache::forget("totp-last:{$this->super->id}");

        return $this->appel($jeton)->postJson('/api/auth/two-factor/step-up', [
            'code' => (new Google2FA)->getCurrentOtp(self::TEST_TWO_FACTOR_SECRET),
        ]);
    }

    private function appel(string $jeton): self
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($jeton);
    }
}
