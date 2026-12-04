<?php

namespace Tests\Feature\Api\Admin;

use App\Models\MaintenanceWindow;
use App\Models\User;
use App\Services\Admin\MaintenanceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

/**
 * TCK-3074 (AC1) — `GET admin/maintenance` dit, en plus du statut public, la fenêtre courante AVEC son auteur
 * (`current`) et les dix dernières fenêtres terminées ou annulées (`history`), chacune avec son issue et ses auteurs.
 * Le statut PUBLIC (`api/maintenance/status`), lui, ne nomme personne.
 */
class MaintenanceHistoryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_trois_issues_dans_l_ordre_avec_leurs_auteurs_et_l_auteur_de_la_fenetre_courante(): void
    {
        $mariama = User::factory()->create(['first_name' => 'Mariama', 'last_name' => 'Diallo']);
        $ibrahima = User::factory()->create(['first_name' => 'Ibrahima', 'last_name' => 'Sarr']);

        // 1. Terminée : du 1er nov. 22:00 au 1er nov. 22:40, par Mariama.
        $this->travelTo('2026-11-01 10:00:00');
        $this->fenetre('2026-11-01 22:00:00', '2026-11-01 22:40:00', 'read_only', $mariama);

        // 2. Annulée en cours : commencée le 10 nov. 22:00, annulée à 22:15 par Ibrahima.
        $this->travelTo('2026-11-10 10:00:00');
        $this->fenetre('2026-11-10 22:00:00', '2026-11-10 23:00:00', 'down', $ibrahima);
        $this->travelTo('2026-11-10 22:15:00');
        $this->app->make(MaintenanceService::class)->cancel($ibrahima);

        // 3. Remplacée avant le début : programmée pour le 26 nov., puis remplacée par une autre le 20 nov.
        $this->travelTo('2026-11-20 09:00:00');
        $this->fenetre('2026-11-26 01:00:00', '2026-11-26 01:30:00', 'banner', $ibrahima);
        $this->app->make(MaintenanceService::class)->schedule([
            'starts_at' => '2026-11-27 22:00:00',
            'ends_at' => '2026-11-27 23:00:00',
            'mode' => 'down',
            'severity' => 'interruption',
            'messages' => ['fr' => 'Fermeture'],
            'banner_lead_minutes' => 30,
        ], $mariama);

        $this->actingAsRole('super_admin');
        $reponse = $this->getJson('/api/admin/maintenance')->assertOk();

        // La fenêtre courante : programmée, avec son auteur.
        $reponse->assertJsonPath('data.current.state', 'scheduled')
            ->assertJsonPath('data.current.mode', 'down')
            ->assertJsonPath('data.current.created_by.name', 'Mariama Diallo')
            ->assertJsonPath('data.current.starts_at', '2026-11-27T22:00:00+00:00')
            ->assertJsonPath('data.current.banner_from', '2026-11-27T21:30:00+00:00')
            ->assertJsonPath('data.current.messages.fr', 'Fermeture')
            ->assertJsonPath('data.current.created_at', '2026-11-20T09:00:00+00:00');

        // L'historique, de la plus récente à la plus ancienne.
        $historique = $reponse->json('data.history');
        $this->assertSame(['cancelled_before_start', 'cancelled', 'completed'], array_column($historique, 'outcome'));
        $this->assertSame(['banner', 'down', 'read_only'], array_column($historique, 'mode'));
        $this->assertSame('Ibrahima Sarr', $historique[0]['created_by']['name']);
        $this->assertSame('Mariama Diallo', $historique[0]['cancelled_by']['name'], 'remplacée par l’auteur de la nouvelle');
        $this->assertSame('2026-11-20T09:00:00+00:00', $historique[0]['cancelled_at']);
        $this->assertSame('Ibrahima Sarr', $historique[1]['cancelled_by']['name']);
        $this->assertSame('2026-11-10T22:15:00+00:00', $historique[1]['cancelled_at']);
        $this->assertSame('Mariama Diallo', $historique[2]['created_by']['name']);
        $this->assertNull($historique[2]['cancelled_by']);
        $this->assertNull($historique[2]['cancelled_at']);
        $this->assertSame('2026-11-01T22:00:00+00:00', $historique[2]['starts_at']);
    }

    public function test_une_fenetre_en_cours_rend_l_etat_active_et_n_est_pas_dans_l_historique(): void
    {
        $this->travelTo('2026-11-26 22:10:00');
        $auteur = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $this->fenetre('2026-11-26 22:00:00', '2026-11-26 23:00:00', 'down', $auteur);

        $this->actingAsRole('super_admin');
        $this->getJson('/api/admin/maintenance')->assertOk()
            ->assertJsonPath('data.active', true)
            ->assertJsonPath('data.current.state', 'active')
            ->assertJsonPath('data.current.created_by.name', 'Awa Ndiaye')
            ->assertJsonPath('data.history', []);
    }

    public function test_sans_fenetre_current_est_nul_et_un_auteur_absent_ne_casse_rien(): void
    {
        $this->travelTo('2026-11-26 10:00:00');
        $this->fenetre('2026-11-20 22:00:00', '2026-11-20 23:00:00', 'banner', null);

        $this->actingAsRole('super_admin');
        $this->getJson('/api/admin/maintenance')->assertOk()
            ->assertJsonPath('data.current', null)
            ->assertJsonPath('data.history.0.outcome', 'completed')
            ->assertJsonPath('data.history.0.created_by', null);
    }

    public function test_l_historique_s_arrete_aux_dix_dernieres(): void
    {
        $this->travelTo('2026-11-30 10:00:00');
        for ($i = 1; $i <= 12; $i++) {
            $this->fenetre(sprintf('2026-11-%02d 22:00:00', $i), sprintf('2026-11-%02d 23:00:00', $i), 'banner', null);
        }

        $this->actingAsRole('super_admin');
        $historique = $this->getJson('/api/admin/maintenance')->assertOk()->json('data.history');

        $this->assertCount(10, $historique);
        $this->assertSame('2026-11-12T22:00:00+00:00', $historique[0]['starts_at']);
        $this->assertSame('2026-11-03T22:00:00+00:00', $historique[9]['starts_at']);
    }

    /** Le statut public ne nomme personne et ne dit pas l'histoire : ce sont des données de la console. */
    public function test_le_statut_public_ne_porte_ni_auteur_ni_historique(): void
    {
        $this->travelTo('2026-11-26 10:00:00');
        $auteur = User::factory()->create(['first_name' => 'Mariama', 'last_name' => 'Diallo']);
        $this->fenetre('2026-11-20 22:00:00', '2026-11-20 23:00:00', 'banner', $auteur);
        $this->fenetre('2026-11-26 22:00:00', '2026-11-26 23:00:00', 'down', $auteur);

        $this->actingAsRole('super_admin');
        $this->getJson('/api/admin/maintenance')->assertOk()->assertJsonPath('data.current.created_by.name', 'Mariama Diallo');

        $public = $this->getJson('/api/maintenance/status')->assertOk();
        $this->assertArrayNotHasKey('current', $public->json('data'));
        $this->assertArrayNotHasKey('history', $public->json('data'));
        $this->assertStringNotContainsString('Mariama', $public->getContent());
    }

    private function fenetre(string $debut, string $fin, string $mode, ?User $auteur): MaintenanceWindow
    {
        return MaintenanceWindow::create([
            'starts_at' => $debut,
            'ends_at' => $fin,
            'mode' => $mode,
            'severity' => $mode === 'banner' ? 'scheduled' : 'interruption',
            'messages' => ['fr' => 'Maintenance planifiée'],
            'banner_lead_minutes' => 30,
            'created_by_id' => $auteur?->id,
        ]);
    }
}
