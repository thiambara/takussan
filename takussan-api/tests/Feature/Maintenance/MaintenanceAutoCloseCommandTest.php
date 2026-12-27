<?php

namespace Tests\Feature\Maintenance;

use App\Events\Maintenance\MaintenanceStatusChanged;
use App\Models\Enums\MaintenanceStatus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MaintenanceActors;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * TCK-592 — AC12 (P10), seconde moitié : sans réponse du demandeur, la demande se clôt d'elle-même
 * au bout de 7 jours — pas avant.
 */
class MaintenanceAutoCloseCommandTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase, SuspensionDAgence;

    public function test_closes_after_seven_days_and_not_at_six(): void
    {
        ['mr' => $old] = $this->maintenanceScenario(MaintenanceStatus::Completed, ['completed_at' => now()->subDays(7)->subMinute()]);
        ['mr' => $recent] = $this->maintenanceScenario(MaintenanceStatus::Completed, ['completed_at' => now()->subDays(6)]);
        ['mr' => $running] = $this->maintenanceScenario(MaintenanceStatus::InProgress, ['completed_at' => now()->subDays(30)]);

        $this->artisan('maintenance:auto-close')->assertSuccessful();

        $this->assertSame(MaintenanceStatus::Closed, $old->refresh()->status);
        $this->assertSame(MaintenanceStatus::Completed, $recent->refresh()->status);
        $this->assertSame(MaintenanceStatus::InProgress, $running->refresh()->status);
    }

    /** TCK-3611 (P295.03) — rien pendant la suspension, puis le terme repoussé de sa durée, que l'écran annonce. */
    public function test_a_suspension_of_the_agency_gives_its_time_back(): void
    {
        ['mr' => $mr, 'tenant' => $locataire, 'agency' => $agence] = $this->maintenanceScenario(MaintenanceStatus::Completed, ['completed_at' => now()]);
        $terme = $mr->completed_at->toImmutable()->addDays(17);

        $this->travel(6)->days();
        $this->suspendreParLaConsole($agence);
        $this->travel(10)->days();
        Sanctum::actingAs($locataire);
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()->assertJsonPath('data.auto_close_at', null);
        $this->postJson("/api/maintenance-requests/{$mr->id}/contest-resolution", ['comment' => 'Fuite encore'])->assertStatus(423);
        $this->artisan('maintenance:auto-close')->assertSuccessful();
        $this->assertSame(MaintenanceStatus::Completed, $mr->refresh()->status);

        $this->leverParLaConsole($agence);
        $this->artisan('maintenance:auto-close')->assertSuccessful();
        Sanctum::actingAs($locataire);
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()
            ->assertJsonPath('data.auto_close_at', $terme->toIso8601String())
            ->assertJsonPath('data.abilities.can_contest_resolution', true);

        $this->travelTo($terme->subMinute());
        $this->artisan('maintenance:auto-close')->assertSuccessful();
        $this->assertSame(MaintenanceStatus::Completed, $mr->refresh()->status);
        $this->travelTo($terme->addMinute());
        $this->artisan('maintenance:auto-close')->assertSuccessful();
        $this->assertSame(MaintenanceStatus::Closed, $mr->refresh()->status);
    }

    public function test_apres_la_levee_le_locataire_conteste_encore(): void
    {
        ['mr' => $mr, 'tenant' => $locataire, 'agency' => $agence] = $this->maintenanceScenario(MaintenanceStatus::Completed, ['completed_at' => now()]);
        $this->travel(6)->days();
        $this->suspendreParLaConsole($agence);
        $this->travel(10)->days();
        $this->leverParLaConsole($agence);
        $this->artisan('maintenance:auto-close')->assertSuccessful();

        Sanctum::actingAs($locataire);
        $this->postJson("/api/maintenance-requests/{$mr->id}/contest-resolution", ['comment' => 'Fuite encore'])->assertOk();
        $this->assertSame(MaintenanceStatus::InProgress, $mr->refresh()->status);
    }

    public function test_emits_auto_closed_with_a_null_actor(): void
    {
        Event::fake([MaintenanceStatusChanged::class]);
        $this->maintenanceScenario(MaintenanceStatus::Completed, ['completed_at' => now()->subDays(8)]);

        $this->artisan('maintenance:auto-close')->assertSuccessful();

        Event::assertDispatchedTimes(MaintenanceStatusChanged::class, 1);
        Event::assertDispatched(MaintenanceStatusChanged::class, fn (MaintenanceStatusChanged $e): bool => $e->actor === null
            && $e->cause === MaintenanceStatusChanged::CAUSE_AUTO_CLOSED
            && $e->to === MaintenanceStatus::Closed);
    }
}
