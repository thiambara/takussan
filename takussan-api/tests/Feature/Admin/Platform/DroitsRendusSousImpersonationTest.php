<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Booking;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\VisitStatus;
use App\Models\MaintenanceRequest;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\LeaseDueFixture;
use Tests\Support\SessionsDImpersonation;
use Tests\TestCase;

/**
 * P317.06 (ADR-0055, amendement du 2026-12-25) — pendant la session, l'API ne rend aucun droit d'écriture ; les lectures,
 * et les faits que l'écran lit, restent. Chaque cas relit la même réponse avec le jeton de la personne : ses droits y sont.
 */
class DroitsRendusSousImpersonationTest extends TestCase
{
    use FabriqueDemandesEtVisites, LeaseDueFixture, RefreshDatabase, SessionsDImpersonation;

    private const LECTURES = ['download_contract', 'can_view_quote_pdf', 'can_view_journal', 'manage', 'feedback_customer'];

    public function test_l_equipe_lue_sous_impersonation_ne_garde_que_ses_lectures(): void
    {
        ['admin' => $admin, 'chemins' => $chemins] = $this->dossier();
        $propre = $admin->createToken('mobile')->plainTextToken;
        $avant = $this->droits($propre, $chemins);
        ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $admin);

        $pendant = $this->droits($jeton, $chemins);

        foreach ($chemins as $objet => $chemin) {
            $this->assertNotSame([], array_diff($this->ouverts($avant[$objet]), self::LECTURES), "témoin : {$objet} s'écrit");
            $this->assertEqualsCanonicalizing(
                array_values(array_intersect($this->ouverts($avant[$objet]), self::LECTURES)), $this->ouverts($pendant[$objet]), $objet);
        }
        $this->assertContains('download_contract', $this->ouverts($pendant['bail']));
        $this->assertContains('manage', $this->ouverts($pendant['visite']));
        $this->assertEqualsCanonicalizing(['can_view_quote_pdf', 'can_view_journal'], $this->ouverts($pendant['intervention']));
        $this->assertSame([], $pendant['intervention']['transitions'], 'une liste de cibles se vide');

        // Hors de la session, la personne garde tous ses droits.
        $this->assertSame($avant, $this->droits($propre, $chemins));
    }

    /** La liste de la suspension laisse au client `cancel` et `pay` : la session les refuse aussi. */
    public function test_le_client_lu_sous_impersonation_n_annule_ni_ne_paie(): void
    {
        ['client' => $client, 'chemins' => $chemins] = $this->dossier();
        $chemins = array_intersect_key($chemins, ['reservation' => 1, 'visite' => 1]);
        $propre = $client->createToken('mobile')->plainTextToken;
        $avant = $this->droits($propre, $chemins);
        $this->assertContains('cancel', $this->ouverts($avant['reservation']), 'témoin');
        $this->assertContains('cancel', $this->ouverts($avant['visite']), 'témoin');
        ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $client);

        $pendant = $this->droits($jeton, $chemins);

        $this->assertSame([], $this->ouverts($pendant['reservation']));
        $this->assertSame(['feedback_customer'], $this->ouverts($pendant['visite']));
    }

    /** Les droits rendus seuls, hors d'un bloc : `rendu()`, `renduDansLAgence()` et `signalement()`. */
    public function test_un_droit_rendu_seul_est_faux_sous_impersonation(): void
    {
        ['admin' => $admin, 'chemins' => $chemins] = $this->dossier();
        $propre = $admin->createToken('mobile')->plainTextToken;
        $seuls = [
            '/api/settings/lease' => 'data.can_edit',
            '/api/leases/defaults?property_id='.basename($chemins['bien']) => 'data.can_edit_agency_settings',
            '/api/maintenance-requests' => 'meta.abilities.can_create',
        ];
        foreach ($seuls as $chemin => $cle) {
            $this->avecLeJeton($propre)->getJson($chemin)->assertOk()->assertJsonPath($cle, true);
        }
        ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $admin);

        foreach ($seuls as $chemin => $cle) {
            $this->avecLeJeton($jeton)->getJson($chemin)->assertOk()->assertJsonPath($cle, false);
        }
        // Aucune agence n'est suspendue : l'avis de suspension ne se montre pas pour autant.
        $this->avecLeJeton($jeton)->getJson('/api/maintenance-requests')->assertOk()->assertJsonPath('meta.agency_suspension', null);

        // Une autre agence suspendue ne rouvre rien.
        $this->agence()->forceFill(['status' => AgencyStatus::Suspended])->save();
        $this->avecLeJeton($jeton)->getJson('/api/maintenance-requests')->assertOk()
            ->assertJsonPath('meta.abilities.can_create', false)->assertJsonPath('meta.agency_suspension', null);
    }

    /** @return array{admin: User, client: User, chemins: array<string, string>} */
    private function dossier(): array
    {
        ['agency' => $agence, 'lease' => $bail, 'agent' => $agent] = $this->leaseDue();
        $admin = $this->personnel($agence, 'agency_admin');
        $client = $this->client();
        $bien = $this->bienDe($agence);
        $bail->forceFill(['property_id' => $this->bienDe($agence)->id])->save();
        $reservation = Booking::factory()->create([
            'property_id' => $bien->id, 'agency_id' => $agence->id, 'status' => BookingStatus::Pending,
            'customer_id' => $this->ficheClient($agence, $client)->id,
            'start_date' => now()->addDays(10)->toDateString(), 'end_date' => now()->addDays(12)->toDateString(),
        ]);
        $visite = PropertyVisit::factory()->create([
            'property_id' => $bien->id, 'agent_id' => $agent->id, 'visitor_id' => $client->id,
            'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3),
        ]);
        $intervention = MaintenanceRequest::factory()->create([
            'property_id' => $bien->id, 'requester_id' => $admin->id,
            'status' => MaintenanceStatus::QuoteSubmitted, 'quote_submitted_at' => now()->subDay(),
        ]);

        return ['admin' => $admin, 'client' => $client, 'chemins' => [
            'bail' => "/api/leases/{$bail->id}",
            'reservation' => "/api/bookings/{$reservation->id}",
            'bien' => "/api/properties/{$bien->id}",
            'visite' => "/api/property-visits/{$visite->id}",
            'intervention' => "/api/maintenance-requests/{$intervention->id}",
        ]];
    }

    /**
     * @param  array<string, string>  $chemins
     * @return array<string, array<string, mixed>>
     */
    private function droits(string $jeton, array $chemins): array
    {
        return array_map(fn (string $chemin): array => $this->avecLeJeton($jeton)->getJson($chemin)->assertOk()->json('data.abilities'), $chemins);
    }

    /** @return list<string> */
    private function ouverts(array $droits): array
    {
        return array_keys(array_filter($droits, fn (mixed $d): bool => $d === true || (is_array($d) && $d !== [])));
    }
}
