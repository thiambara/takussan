<?php

namespace Tests\Feature\Agency;

use App\Jobs\EscalateUrgentMaintenanceJob;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\MaintenancePriority;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\User;
use App\Notifications\UrgentMaintenanceCreatedNotification;
use App\Services\Admin\PlatformSettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Support\LeaseDueFixture;

/**
 * P318.03 (TCK-3730 ; ADR-0048, amendement du 2026-12-25, point 4) — une agence `inactive` sans aucun personnel actif suit
 * la suspension : pas de pénalité sur un loyer que personne ne peut encaisser, et l'urgence part à l'assistance Takussan.
 * Une agence `inactive` qui garde du personnel ne change pas.
 */
class AgenceFermeeSansPersonnelTest extends ApiTestCase
{
    use LeaseDueFixture, RefreshDatabase;

    private const ASSISTANCE = 'assistance@takussan.test';

    private Agency $agence;

    private Lease $bail;

    private LeasePayment $loyer;

    private User $locataire;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo(Carbon::parse('2026-12-04 09:00:00'));
        ['agency' => $this->agence, 'lease' => $this->bail, 'payment' => $this->loyer, 'tenant' => $this->locataire, 'agent' => $this->agent] = $this->leaseDue(payment: [
            'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Pending, 'due_date' => '2026-12-05',
            'late_fee_amount' => null, 'late_fee_applied_at' => null,
        ]);
        $this->bail->property->forceFill(['agency_id' => $this->agence->id])->save();
        $this->agence->forceFill(['status' => AgencyStatus::Inactive, 'primary_admin_id' => null])->save();
        app(PlatformSettingService::class)->bulkUpdate(['support.email' => self::ASSISTANCE], $this->agent);
    }

    public function test_aucune_penalite_ne_nait_quand_plus_personne_n_encaisse(): void
    {
        $this->fermerLeEnLigne();
        $this->sansPersonnel();

        $this->assertFalse($this->penalise());
    }

    public function test_avec_du_personnel_la_penalite_ne_change_pas(): void
    {
        $this->fermerLeEnLigne();

        $this->assertTrue($this->penalise());
    }

    /** Comme sous une suspension (TCK-3613) : payable en ligne, le loyer garde ses règles. */
    public function test_payable_en_ligne_la_penalite_ne_change_pas(): void
    {
        $this->sansPersonnel();

        $this->assertTrue($this->penalise());
    }

    public function test_la_panne_urgente_part_a_l_assistance_puis_son_escalade(): void
    {
        $this->sansPersonnel();
        $this->signaler();

        $this->assertSame([false], $this->alertesALAssistance());
        $avis = Notification::sent(new AnonymousNotifiable, UrgentMaintenanceCreatedNotification::class)->sole();
        $courriel = $avis->toMail(new AnonymousNotifiable)->render()->toHtml();
        $this->assertStringContainsString(e($this->agence->name), $courriel);
        $this->assertStringContainsString(e($this->bail->property->title), $courriel);
        $this->assertSame(['mail'], $avis->via(new AnonymousNotifiable));

        $this->travel(2)->hours();
        (new EscalateUrgentMaintenanceJob)->handle();
        (new EscalateUrgentMaintenanceJob)->handle();

        $this->assertSame([false, true], $this->alertesALAssistance());
    }

    public function test_le_passage_en_urgent_part_aussi_a_l_assistance(): void
    {
        $this->sansPersonnel();
        $bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->bail->property->forceFill(['user_id' => $bailleur->id])->save();
        $demande = MaintenanceRequest::factory()->create(['property_id' => $this->bail->property_id, 'priority' => MaintenancePriority::Normal, 'requester_id' => $bailleur->id]);

        $this->actingAsApi($bailleur)->patchJson("/api/maintenance-requests/{$demande->id}", ['priority' => 'urgent'])->assertOk();

        $this->assertSame([false], $this->alertesALAssistance());
    }

    public function test_avec_du_personnel_rien_ne_part_a_l_assistance(): void
    {
        $this->signaler();
        $this->travel(2)->hours();
        (new EscalateUrgentMaintenanceJob)->handle();

        $this->assertSame([], $this->alertesALAssistance());
    }

    /** Une agence active sans personnel n'est pas fermée : elle garde ses règles. */
    public function test_une_agence_active_n_est_pas_concernee(): void
    {
        $this->sansPersonnel();
        $this->agence->forceFill(['status' => AgencyStatus::Active])->save();
        $this->signaler();

        $this->assertSame([], $this->alertesALAssistance());
    }

    public function test_sans_adresse_d_assistance_l_urgence_est_dite_au_journal(): void
    {
        $this->sansPersonnel();
        app(PlatformSettingService::class)->bulkUpdate(['support.email' => null], $this->agent);
        Log::spy();
        $this->signaler();

        $this->assertSame([], $this->alertesALAssistance());
        Log::shouldHaveReceived('warning')->withArgs(fn (string $message, array $contexte = []): bool => ($contexte['agency_id'] ?? null) === $this->agence->id
            && isset($contexte['maintenance_request_id']))->once();
    }

    private function sansPersonnel(): void
    {
        $this->agent->agentProfiles()->delete();
    }

    private function fermerLeEnLigne(): void
    {
        Integration::query()->where('agency_id', $this->agence->id)->update(['is_active' => false]);
    }

    private function penalise(): bool
    {
        $this->travelTo(Carbon::parse('2026-12-08 02:00:00'));
        app()->call([new ApplyLateFeesJob, 'handle']);

        return $this->loyer->fresh()->late_fee_applied_at !== null;
    }

    private function signaler(): void
    {
        $this->actingAsApi($this->locataire)->postJson('/api/maintenance-requests', [
            'property_id' => $this->bail->property_id, 'title' => 'Fuite', 'description' => 'De l’eau partout',
            'category' => 'plumbing', 'priority' => 'urgent',
        ])->assertCreated();
    }

    /** @return list<bool> pour chaque alerte reçue par l'assistance, est-ce l'escalade */
    private function alertesALAssistance(): array
    {
        return Notification::sent(new AnonymousNotifiable, UrgentMaintenanceCreatedNotification::class,
            fn ($n, $canaux, AnonymousNotifiable $a): bool => $a->routes === ['mail' => self::ASSISTANCE])
            ->map(fn (UrgentMaintenanceCreatedNotification $n): bool => $n->isEscalation)->values()->all();
    }
}
