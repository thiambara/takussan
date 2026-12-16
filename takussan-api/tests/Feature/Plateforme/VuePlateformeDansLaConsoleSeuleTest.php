<?php

namespace Tests\Feature\Plateforme;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Support\Plateforme\ConsoleCourante;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Support\SessionsDImpersonation;

/**
 * TCK-3090 (ADR-0144) — le super-admin n'a la vue de toutes les agences que dans la console
 * (`/api/admin/*`). Dans `/app`, il est un compte comme un autre : ses profils, et rien d'autre.
 *
 * Constat d'origine (2026-12-16, base de développement) : `GET /api/properties` rendait 572 biens au
 * super-admin contre 209 à l'admin de l'agence 1, et 572 encore avec un profil d'admin de l'agence 1 actif.
 */
class VuePlateformeDansLaConsoleSeuleTest extends ApiTestCase
{
    use RefreshDatabase;
    use SessionsDImpersonation;

    private Agency $agenceA;

    private Agency $agenceB;

    /** @var array<string, array{a: int, b: int}> */
    private array $fiches = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->agenceA = Agency::factory()->create();
        $this->agenceB = Agency::factory()->create();

        foreach (['a' => $this->agenceA, 'b' => $this->agenceB] as $cle => $agence) {
            $bien = Property::factory()->create(['agency_id' => $agence->id]);
            $this->fiches['properties'][$cle] = $bien->id;
            $this->fiches['customers'][$cle] = Customer::factory()->create(['agency_id' => $agence->id])->id;
            $this->fiches['leases'][$cle] = Lease::factory()->create(['property_id' => $bien->id, 'agency_id' => $agence->id])->id;
            $this->fiches['property-visits'][$cle] = PropertyVisit::factory()->create(['property_id' => $bien->id])->id;
            $this->fiches['bookings'][$cle] = Booking::factory()->create(['property_id' => $bien->id, 'agency_id' => $agence->id])->id;
            $this->fiches['invoices'][$cle] = Invoice::factory()->create(['agency_id' => $agence->id])->id;
        }
    }

    /** Un super-admin SANS profil d'agence (le compte de l'équipe Takussan). */
    private function superAdminSansAgence(): User
    {
        $user = User::factory()->create([
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        $this->materializeRoleProfile($user, 'super_admin');
        $this->actingAsWithStepUp($user);

        return $user;
    }

    /** @return list<int> */
    private function identifiants(string $route): array
    {
        $reponse = $this->apiGet('/api/'.$route.(str_contains($route, '?') ? '&' : '?').'per_page=100')->assertOk();

        return collect($reponse->json('data'))->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
    }

    public function test_dans_app_le_super_admin_sans_profil_ne_lit_aucune_fiche_d_agence(): void
    {
        $this->superAdminSansAgence();

        foreach (array_keys($this->fiches) as $route) {
            $ids = $this->identifiants($route);
            $this->assertNotContains($this->fiches[$route]['a'], $ids, "/api/{$route} rend une fiche de l'agence A");
            $this->assertNotContains($this->fiches[$route]['b'], $ids, "/api/{$route} rend une fiche de l'agence B");
        }
    }

    public function test_avec_un_profil_d_admin_il_lit_exactement_ce_que_lit_un_autre_admin_de_l_agence(): void
    {
        $autreAdmin = User::factory()->create([
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        AgencyAdminProfile::query()->create(['user_id' => $autreAdmin->id, 'agency_id' => $this->agenceA->id]);
        $this->actingAs($autreAdmin, 'sanctum');
        $attendu = [];
        foreach (array_keys($this->fiches) as $route) {
            $attendu[$route] = $this->identifiants($route);
            // Témoin : la fiche de A est lisible par un admin de A — l'absence côté super-admin n'est pas un vide de données.
            $this->assertContains($this->fiches[$route]['a'], $attendu[$route], "témoin : l'admin de A lit sa fiche sur /api/{$route}");
        }

        $sa = $this->superAdminSansAgence();
        $profil = AgencyAdminProfile::query()->create(['user_id' => $sa->id, 'agency_id' => $this->agenceA->id]);
        $enTete = ['X-Profile-Id' => 'agency_admin:'.$profil->id];

        foreach (array_keys($this->fiches) as $route) {
            $ids = collect($this->apiGet('/api/'.$route.'?per_page=100', $enTete)->assertOk()->json('data'))
                ->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
            $this->assertSame($attendu[$route], $ids, "/api/{$route} : le super-admin admin de A doit lire ce que lit un admin de A");
            $this->assertNotContains($this->fiches[$route]['b'], $ids);
        }
    }

    public function test_dans_app_il_ne_modifie_pas_le_bien_d_une_autre_agence(): void
    {
        $this->superAdminSansAgence();

        $this->apiPatch('/api/properties/'.$this->fiches['properties']['b'], ['title' => 'Réécrit depuis /app'])
            ->assertForbidden();
        $this->assertNotSame('Réécrit depuis /app', Property::query()->find($this->fiches['properties']['b'])->title);
    }

    public function test_la_console_garde_la_vue_de_toutes_les_agences(): void
    {
        $this->superAdminSansAgence();

        $ids = collect($this->apiGet('/api/admin/properties?per_page=100')->assertOk()->json('data'))
            ->pluck('id')->map(fn ($id) => (int) $id)->all();
        $this->assertContains($this->fiches['properties']['a'], $ids);
        $this->assertContains($this->fiches['properties']['b'], $ids);
    }

    public function test_un_seul_profil_d_agence_est_lie_sans_en_tete_comme_pour_tout_compte(): void
    {
        $sa = $this->superAdminSansAgence();
        $profil = AgencyAdminProfile::query()->create(['user_id' => $sa->id, 'agency_id' => $this->agenceA->id]);
        // Le garde conserve l'instance d'une requête à l'autre : on repart du compte tel qu'en base.
        $this->actingAsWithStepUp($sa->fresh());

        $this->apiGet('/api/auth/me')->assertOk()
            ->assertJsonPath('active_profile_id', 'agency_admin:'.$profil->id);
        // Et la liste suit le profil lié : le bien de A, jamais celui de B.
        $ids = $this->identifiants('properties');
        $this->assertContains($this->fiches['properties']['a'], $ids);
        $this->assertNotContains($this->fiches['properties']['b'], $ids);
    }

    /**
     * ADR-0144 § 4 (choix 4a) — agir pour une agence ne passe que par l'impersonation d'ADR-0055, ouverte dans
     * la console : sous le jeton de la session, le super-admin voit exactement ce que voit l'admin de B, et rien
     * de A ; la session est en lecture seule (ADR-0055), elle n'ouvre aucune écriture.
     */
    public function test_agir_pour_une_agence_passe_par_l_impersonation_ouverte_dans_la_console(): void
    {
        $adminB = User::factory()->create();
        $this->materializeRoleProfile($adminB, 'agency_admin', $this->agenceB);

        ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $adminB);
        $this->avecLeJeton($jeton);

        foreach (['properties', 'customers', 'leases'] as $route) {
            $ids = collect($this->getJson('/api/'.$route.'?per_page=100')->assertOk()->json('data'))->pluck('id')->map(fn ($id) => (int) $id);
            $this->assertContains($this->fiches[$route]['b'], $ids, "sous impersonation de l'admin de B, /api/{$route} rend la fiche de B");
            $this->assertNotContains($this->fiches[$route]['a'], $ids, "sous impersonation de l'admin de B, /api/{$route} ne rend rien de A");
        }

        $this->patchJson('/api/properties/'.$this->fiches['properties']['b'], ['title' => 'Écrit sous impersonation'])
            ->assertForbidden()->assertJsonPath('code', 'impersonation.read_only');
    }

    public function test_hors_requete_la_vue_plateforme_ne_vaut_que_dans_l_enrobage_de_la_console(): void
    {
        $sa = User::factory()->create();
        $this->materializeRoleProfile($sa, 'super_admin');

        $this->assertTrue($sa->isSuperAdmin(), 'l\'identité ne dépend pas de la requête');
        $this->assertFalse($sa->agitEnConsole(), 'hors requête de la console, pas de vue plateforme');
        $this->assertTrue(ConsoleCourante::pendant(fn () => $sa->agitEnConsole()));
        $this->assertFalse($sa->agitEnConsole(), 'l\'enrobage se referme');
    }
}
