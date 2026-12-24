<?php

namespace Tests\Feature\Visits;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * TCK-3472 (P290.01 ; ADR-0031, amendement du 2026-12-24, point 1) — planifier une visite rend le nom, le
 * téléphone et l'e-mail de la fiche choisie : l'agent doit la lire, sauf si la demande citée la porte déjà.
 */
class VisiteDUneFicheIllisibleTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private Customer $ficheDUnCollegue;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->agency = $this->agence();
        $this->agent = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $this->ficheDUnCollegue = $this->ficheClient($this->agency, null, [
            'added_by_id' => $this->agencyAgent($this->agency)->id,
            'phone' => '+221771234567',
        ]);
        $this->bien = $this->bienDe($this->agency);
        Sanctum::actingAs($this->agent);
    }

    /** @param  array<string, mixed>  $corps */
    private function planifier(array $corps): TestResponse
    {
        return $this->postJson('/api/property-visits', $corps + [
            'property_id' => $this->bien->id,
            'scheduled_at' => $this->creneau(),
        ]);
    }

    private function demandePour(?Customer $fiche): PropertyContactLead
    {
        return PropertyContactLead::factory()->create([
            'property_id' => $this->bien->id,
            'agency_id' => $this->agency->id,
            'recipient_user_id' => $this->agent->id,
            'customer_id' => $fiche?->id,
        ]);
    }

    public function test_la_fiche_d_un_collegue_est_refusee_comme_un_identifiant_inconnu(): void
    {
        $this->getJson("/api/customers/{$this->ficheDUnCollegue->id}")->assertForbidden();

        $refus = $this->planifier(['customer_id' => $this->ficheDUnCollegue->id])->assertStatus(422);
        $inconnu = $this->planifier(['customer_id' => 999_999_999])->assertStatus(422);

        $this->assertSame($inconnu->json(), $refus->json());
        $this->assertSame(0, PropertyVisit::query()->count());
        Notification::assertNothingSent();
    }

    public function test_sa_propre_fiche_passe(): void
    {
        $sienne = $this->ficheClient($this->agency, null, ['added_by_id' => $this->agent->id]);

        $this->planifier(['customer_id' => $sienne->id])->assertCreated()->assertJsonPath('data.customer_id', $sienne->id);
    }

    public function test_la_fiche_que_porte_deja_sa_demande_passe(): void
    {
        $demande = $this->demandePour($this->ficheDUnCollegue);

        $this->planifier(['customer_id' => $this->ficheDUnCollegue->id, 'contact_lead_id' => $demande->id])
            ->assertCreated()
            ->assertJsonPath('data.customer_id', $this->ficheDUnCollegue->id);
    }

    /** L'exception vaut pour la fiche de la demande, pas pour une autre citée avec elle. */
    public function test_une_demande_n_ouvre_pas_une_autre_fiche(): void
    {
        $autre = $this->ficheClient($this->agency, null, ['added_by_id' => $this->agent->id]);

        foreach ([$this->demandePour(null), $this->demandePour($autre)] as $demande) {
            $this->planifier(['customer_id' => $this->ficheDUnCollegue->id, 'contact_lead_id' => $demande->id])
                ->assertStatus(422)
                ->assertJsonValidationErrors('customer_id');
        }

        $this->assertSame(0, PropertyVisit::query()->count());
    }
}
