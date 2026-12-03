<?php

namespace Tests\Feature\Privacy;

use App\Jobs\SendAdminAlert;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\PrivacyRequest;
use Carbon\CarbonInterface;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3081 (audit 09, décision 6a ; AC8) — l'alerte à 3 jours de l'échéance d'une demande de droits
 * (`privacy:flag-due-soon`) : une fois par demande, sans donnée du demandeur, lue par le seul `super_admin`.
 */
class PrivacyRequestDueSoonAlertTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake([SendAdminAlert::class]);
        config(['privacy.rights_request_deadline_days' => 30]);
        $this->travelTo('2026-12-03 07:00:00');
        AlertRule::create([
            'event' => 'privacy_request_due_soon',
            'channels_json' => ['email'],
            'recipients_json' => ['emails' => ['dpo@example.test']],
            'is_active' => true,
        ]);
    }

    public function test_une_demande_a_j_plus_3_declenche_une_fois_sans_donnee_du_demandeur(): void
    {
        $proche = $this->demande(now()->subDays(27)); // échéance J+3
        $this->demande(now()->subDays(20));            // J+10 : pas encore
        $this->demande(now()->subDays(35));            // J-5 : en retard, la file du registre la porte

        $this->artisan('privacy:flag-due-soon')->assertSuccessful();
        $this->artisan('privacy:flag-due-soon')->assertSuccessful();

        $declenchement = AlertTrigger::query()->where('event', 'privacy_request_due_soon')->sole();
        $this->assertSame($proche->id, (int) $declenchement->subject_id);
        $this->assertSame(1, Activity::query()->where('event', 'privacy_request_due_soon')->count());

        $json = json_encode([$declenchement->detail, Activity::query()->where('event', 'privacy_request_due_soon')->sole()->properties], JSON_UNESCAPED_UNICODE);
        $this->assertStringNotContainsString('Awa Témoin', $json);
        $this->assertStringNotContainsString('awa@example.test', $json);
        $this->assertSame(['type', 'due_at'], array_keys((array) $declenchement->detail));

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $ligne = collect($this->getJson('/api/admin/alert-triggers')->assertOk()->json('data'))->sole();
        $this->assertSame('privacy_request', $ligne['subject']['type'] ?? $ligne['subject_summary']['type'] ?? null);
        $this->assertStringNotContainsString('Awa', json_encode($ligne, JSON_UNESCAPED_UNICODE));
    }

    public function test_une_demande_rouverte_puis_a_nouveau_proche_ne_realerte_pas(): void
    {
        $proche = $this->demande(now()->subDays(27));
        $this->artisan('privacy:flag-due-soon');
        $proche->update(['status' => 'answered']);
        $proche->update(['status' => 'in_progress']);

        $this->artisan('privacy:flag-due-soon');

        $this->assertSame(1, AlertTrigger::query()->where('event', 'privacy_request_due_soon')->count());
    }

    public function test_viewer_et_support_ne_le_voient_ni_dans_l_index_ni_dans_summary(): void
    {
        $this->demande(now()->subDays(27));
        $this->artisan('privacy:flag-due-soon');

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->app['auth']->forgetGuards();
            $this->agirEnOperateur($niveau);
            $this->getJson('/api/admin/alert-triggers')->assertOk()->assertJsonPath('meta.total', 0);
            $this->getJson('/api/admin/alert-triggers?filter[event]=privacy_request_due_soon')->assertOk()->assertJsonPath('meta.total', 0);
            $this->getJson('/api/admin/alert-triggers/summary')->assertOk()->assertJsonPath('data.to_see', 0);
        }
    }

    private function demande(CarbonInterface $recueLe): PrivacyRequest
    {
        return PrivacyRequest::query()->create([
            'type' => 'access', 'channel' => 'email', 'received_at' => $recueLe,
            'requester_name' => 'Awa Témoin', 'requester_contact' => 'awa@example.test',
        ]);
    }
}
