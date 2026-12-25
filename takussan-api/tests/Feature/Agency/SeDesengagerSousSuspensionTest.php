<?php

namespace Tests\Feature\Agency;

use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\PropertyVisit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\LeaseDueFixture;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * ADR-0048, amendement du 2026-12-25, points 2 et 3 — l'agence suspendue, un tiers se désengage encore : le locataire
 * donne ou retire son préavis (TCK-3601), le visiteur annule sa visite (TCK-3603). Rien d'autre ne s'ouvre, ni pour lui, ni pour personne d'autre.
 */
class SeDesengagerSousSuspensionTest extends TestCase
{
    use FabriqueDemandesEtVisites, LeaseDueFixture, RefreshDatabase, SuspensionDAgence;

    public function test_le_locataire_donne_puis_retire_son_preavis(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire] = $this->bailEnCours();
        $this->suspendreParLaConsole($agence);
        Sanctum::actingAs($locataire);

        // Le délai court de ce jour : un jour trop tôt est refusé, le terme exact passe.
        $this->preavis($bail, 29)->assertStatus(422);
        $this->preavis($bail, 30)->assertCreated();
        $this->assertSame(LeaseStatus::Terminating, $bail->fresh()->status);

        $this->deleteJson("/api/leases/{$bail->id}/early-termination")->assertOk();
        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
    }

    public function test_aucune_autre_ecriture_sur_le_bail_ne_s_ouvre(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire, 'agent' => $agent] = $this->bailEnCours();
        $this->suspendreParLaConsole($agence);

        Sanctum::actingAs($locataire);
        $this->assertVerrouille($this->patchJson("/api/leases/{$bail->id}", []));
        $this->assertVerrouille($this->postJson("/api/leases/{$bail->id}/early-termination/confirm"));

        foreach ([$agent, $this->client()] as $autre) {
            Sanctum::actingAs($autre);
            $this->assertVerrouille($this->preavis($bail, 60));
            $this->assertVerrouille($this->deleteJson("/api/leases/{$bail->id}/early-termination"));
        }
        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
    }

    public function test_le_demandeur_annule_sa_visite_et_ne_fait_rien_d_autre(): void
    {
        $agence = $this->agence();
        $agent = $this->personnel($agence);
        $visiteur = $this->client();
        $visites = collect([
            ['visitor_id' => $visiteur->id],
            ['visitor_id' => null, 'customer_id' => $this->ficheClient($agence, $visiteur)->id],
        ])->map(fn (array $demandeur) => PropertyVisit::factory()->create($demandeur + [
            'property_id' => $this->bienDe($agence)->id, 'agent_id' => $agent->id,
            'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3),
        ]));
        $this->suspendreParLaConsole($agence);

        foreach ($visites as $visite) {
            foreach ([$agent, $this->client()] as $autre) {
                Sanctum::actingAs($autre);
                $this->assertVerrouille($this->postJson("/api/property-visits/{$visite->id}/cancel"));
            }

            Sanctum::actingAs($visiteur);
            $this->assertVerrouille($this->postJson("/api/property-visits/{$visite->id}/reschedule", ['scheduled_at' => now()->addDays(5)->toIso8601String()]));
            $this->postJson("/api/property-visits/{$visite->id}/cancel")->assertOk();
            $this->assertSame(VisitStatus::Cancelled, $visite->fresh()->status);
        }
    }

    /** @return array<string, mixed> */
    private function bailEnCours(): array
    {
        $ctx = $this->leaseDue(payment: ['status' => PaymentStatus::Paid, 'late_fee_amount' => 0, 'late_fee_applied_at' => null]);
        $ctx['lease']->forceFill([
            'property_id' => $this->bienDe($ctx['agency'])->id, 'notice_period_days' => 30,
            'start_date' => now()->subMonths(6)->toDateString(), 'end_date' => now()->addMonths(18)->toDateString(),
        ])->save();

        return $ctx;
    }

    private function preavis(Lease $bail, int $jours): TestResponse
    {
        return $this->postJson("/api/leases/{$bail->id}/early-termination", ['effective_date' => now()->addDays($jours)->toDateString()]);
    }

    private function assertVerrouille(TestResponse $reponse): void
    {
        $reponse->assertStatus(423)->assertJsonPath('code', 'agency.suspended');
    }
}
