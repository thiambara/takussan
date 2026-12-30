<?php

namespace Tests\Feature\Agency;

use App\Models\AccountDeletionRequest;
use App\Models\Enums\VisitStatus;
use App\Models\PropertyVisit;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\TestCase;

/**
 * P318.07 (TCK-3734 ; ADR-0048, amendement du 2026-12-25) — l'effacement demandé fermera l'agence : un créneau ou une
 * nuit d'après cette date est indisponible, sans que rien dise pourquoi. La demande annulée, tout redevient libre.
 */
class RendezVousApresLaFermetureTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    private AccountDeletionRequest $demande;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo(CarbonImmutable::parse('2026-06-01 08:00', 'Africa/Dakar'));
        $this->buildStakeholders();
        $this->agent->agentProfiles()->delete();
        $admin = $this->agencyAdmin($this->agency);
        // L'effacement tombe le 20 juin à midi.
        $this->demande = AccountDeletionRequest::factory()->create([
            'user_id' => $admin->id, 'scheduled_for' => CarbonImmutable::parse('2026-06-20 12:00', 'Africa/Dakar'),
        ]);
        Sanctum::actingAs($this->client);
    }

    public function test_une_visite_d_avant_la_fermeture_est_acceptee_une_d_apres_refusee(): void
    {
        $this->visiter('2026-06-20T11:30:00Z')->assertCreated();
        $this->visiter('2026-06-20T12:00:00Z')->assertStatus(422)->assertJsonPath('code', 'visit.slot_overlap');
        $this->visiter('2026-06-25T10:00:00Z')->assertStatus(422)->assertJsonPath('code', 'visit.slot_overlap');
        $this->postJson("/api/public/properties/{$this->property->slug}/visit-request", ['date' => '2026-06-25', 'preferred_window' => 'morning'])
            ->assertStatus(422)->assertJsonPath('code', 'visit.slot_overlap');
        $this->assertSame(1, PropertyVisit::query()->count());
    }

    public function test_la_grille_des_creneaux_s_arrete_a_la_fermeture(): void
    {
        $libres = fn (string $jour): array => collect($this->getJson("/api/public/properties/{$this->property->slug}/visit-slots?date={$jour}")
            ->assertOk()->json('data.slots'))->where('available', true)->pluck('label')->all();

        $this->assertSame(['09:00', '09:30', '10:00', '10:30', '11:00', '11:30'], $libres('2026-06-20'));
        $this->assertSame([], $libres('2026-06-21'));
        $this->assertNotSame([], $libres('2026-06-19'));
    }

    public function test_un_sejour_d_avant_la_fermeture_est_accepte_un_d_apres_refuse(): void
    {
        $this->sejourner('2026-06-15', '2026-06-20')->assertCreated();
        $this->sejourner('2026-06-22', '2026-06-24')->assertStatus(422)->assertJsonPath('code', 'booking.dates_unavailable');
        $this->sejourner('2026-06-18', '2026-06-24')->assertStatus(422)->assertJsonPath('code', 'booking.dates_unavailable');
        $this->getJson("/api/public/properties/{$this->property->slug}/availability?from=2026-06-01&to=2026-07-01")
            ->assertOk()->assertJsonPath('data.occupied', [['start' => '2026-06-20', 'end' => '2026-07-01']]);
    }

    public function test_un_rendez_vous_deja_pris_se_confirme_mais_ne_se_deplace_pas_apres_la_fermeture(): void
    {
        $prise = $this->visite('2026-06-25 10:00');
        $avant = $this->visite('2026-06-10 10:00');

        $this->postJson("/api/property-visits/{$avant->id}/reschedule", ['scheduled_at' => '2026-06-26T10:00:00Z'])
            ->assertStatus(422)->assertJsonPath('code', 'visit.slot_overlap');

        Sanctum::actingAs($this->demande->user);
        $this->postJson("/api/property-visits/{$avant->id}/confirm", ['scheduled_at' => '2026-06-26T10:00:00Z'])
            ->assertStatus(422)->assertJsonPath('code', 'visit.slot_overlap');
        $this->patchJson("/api/property-visits/{$avant->id}", ['scheduled_at' => '2026-06-26T10:00:00Z'])
            ->assertStatus(422)->assertJsonPath('code', 'visit.slot_overlap');
        $tranche = $this->visite('2026-06-26 14:00');
        $tranche->update(['preferred_window' => 'afternoon']);
        $this->postJson("/api/property-visits/{$prise->id}/confirm")->assertOk();
        $this->postJson("/api/property-visits/{$tranche->id}/confirm", ['scheduled_at' => '2026-06-26T15:00:00Z'])->assertOk();
        $this->patchJson("/api/property-visits/{$prise->id}", ['notes' => 'Portail bleu'])->assertOk();
    }

    public function test_la_demande_annulee_ou_un_collegue_qui_reste_rien_n_est_refuse(): void
    {
        $collegue = $this->agencyAdmin($this->agency);
        $this->visiter('2026-06-25T10:00:00Z')->assertCreated();
        $collegue->agencyAdminProfiles()->delete();
        $this->visiter('2026-06-26T10:00:00Z')->assertStatus(422);

        $this->demande->delete();
        $this->visiter('2026-06-26T10:00:00Z')->assertCreated();
        $this->sejourner('2026-06-22', '2026-06-24')->assertCreated();
    }

    private function visiter(string $instant)
    {
        return $this->postJson("/api/public/properties/{$this->property->slug}/visit-request", ['scheduled_at' => $instant]);
    }

    private function sejourner(string $du, string $au)
    {
        return $this->postJson("/api/public/properties/{$this->property->slug}/booking-request", ['start_date' => $du, 'end_date' => $au, 'guests' => 2]);
    }

    private function visite(string $le): PropertyVisit
    {
        return PropertyVisit::factory()->create([
            'property_id' => $this->property->id, 'visitor_id' => $this->client->id, 'agent_id' => null, 'customer_id' => null,
            'status' => VisitStatus::Scheduled, 'preferred_window' => null, 'scheduled_at' => CarbonImmutable::parse($le, 'UTC'),
        ]);
    }
}
