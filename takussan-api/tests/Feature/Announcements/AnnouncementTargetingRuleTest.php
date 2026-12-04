<?php

namespace Tests\Feature\Announcements;

use App\Models\Agency;
use App\Models\Announcement;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\AnnouncementSeverity;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Announcements\AnnouncementResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-3054 (ADR-0005, amendement du 2026-12-03) — la règle de ciblage des annonces :
 * public = rôles ∪ critères ; les agences RESTREIGNENT ; la part progressive RESTREINT ; et le
 * compte d'audience est ce même prédicat, compté.
 */
class AnnouncementTargetingRuleTest extends TestCase
{
    use RefreshDatabase;

    private Agency $dakar;

    private Agency $teranga;

    private Property $bienDakar;

    private Property $bienTeranga;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dakar = Agency::factory()->create(['name' => 'Dakar Immo']);
        $this->teranga = Agency::factory()->create(['name' => 'Teranga']);
        $this->bienDakar = Property::factory()->create(['agency_id' => $this->dakar->id]);
        $this->bienTeranga = Property::factory()->create(['agency_id' => $this->teranga->id]);
    }

    /** AC3 — `audiences:[tenants]` : le bail EN COURS seul. */
    public function test_le_critere_locataires_retient_le_bail_en_cours_seul(): void
    {
        $annonce = $this->annonce(['audiences' => ['tenants']]);

        $actif = $this->locataire($this->bienDakar, LeaseStatus::Active);
        $preavis = $this->locataire($this->bienDakar, LeaseStatus::Terminating);
        $termine = $this->locataire($this->bienDakar, LeaseStatus::Terminated);
        $agent = $this->agent($this->dakar);

        $this->assertTrue($this->atteint($annonce, $actif));
        $this->assertTrue($this->atteint($annonce, $preavis), 'le préavis est un bail en cours (Lease::ONGOING_STATUSES)');
        $this->assertFalse($this->atteint($annonce, $termine));
        $this->assertFalse($this->atteint($annonce, $agent));

        // Par la route du bandeau, comme le locataire la lit.
        $this->actingAs($actif)->getJson('/api/announcements/active')->assertOk()->assertJsonPath('data.0.id', $annonce->id);
        $this->actingAs($termine)->getJson('/api/announcements/active')->assertOk()->assertJsonCount(0, 'data');
    }

    /** AC3 — `audiences:[clients]` : une réservation (par la fiche client) ou une visite. */
    public function test_le_critere_clients_retient_reservation_et_visite(): void
    {
        $annonce = $this->annonce(['audiences' => ['clients']]);

        $reservant = $this->reservant($this->bienDakar);
        $visiteur = User::factory()->create();
        PropertyVisit::factory()->create(['property_id' => $this->bienTeranga->id, 'visitor_id' => $visiteur->id]);
        $visiteParFiche = User::factory()->create();
        PropertyVisit::factory()->create([
            'property_id' => $this->bienTeranga->id,
            'visitor_id' => null,
            'customer_id' => Customer::factory()->create(['user_id' => $visiteParFiche->id])->id,
        ]);
        $reservationSupprimee = $this->reservant($this->bienDakar);
        Booking::query()->whereIn('customer_id', Customer::query()->where('user_id', $reservationSupprimee->id)->select('id'))->delete();
        $personne = User::factory()->create();

        $this->assertTrue($this->atteint($annonce, $reservant));
        $this->assertTrue($this->atteint($annonce, $visiteur));
        $this->assertTrue($this->atteint($annonce, $visiteParFiche));
        $this->assertFalse($this->atteint($annonce, $reservationSupprimee), 'une réservation supprimée ne compte pas');
        $this->assertFalse($this->atteint($annonce, $personne));
    }

    /** AC4 — les agences RESTREIGNENT les rôles cochés (avant : OU, l'agent de Teranga était atteint). */
    public function test_les_agences_restreignent_les_roles(): void
    {
        $annonce = $this->annonce(['roles' => ['agent'], 'agency_ids' => [$this->dakar->id]]);

        $agentDakar = $this->agent($this->dakar);
        $agentTeranga = $this->agent($this->teranga);
        $adminDakar = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $adminDakar->id, 'agency_id' => $this->dakar->id]);
        // Lecture prudente : le rôle doit être tenu DANS l'agence cochée.
        $agentTerangaProprietaireDakar = $this->agent($this->teranga);
        OwnerProfile::factory()->create(['user_id' => $agentTerangaProprietaireDakar->id, 'agency_id' => $this->dakar->id]);

        $this->assertTrue($this->atteint($annonce, $agentDakar));
        $this->assertFalse($this->atteint($annonce, $agentTeranga));
        $this->assertFalse($this->atteint($annonce, $adminDakar));
        $this->assertFalse($this->atteint($annonce, $agentTerangaProprietaireDakar));
    }

    /** Les agences restreignent aussi un critère : le bail porte sur un bien de l'agence. */
    public function test_les_agences_restreignent_les_criteres(): void
    {
        $annonce = $this->annonce(['audiences' => ['tenants'], 'agency_ids' => [$this->teranga->id]]);

        $this->assertTrue($this->atteint($annonce, $this->locataire($this->bienTeranga, LeaseStatus::Active)));
        $this->assertFalse($this->atteint($annonce, $this->locataire($this->bienDakar, LeaseStatus::Active)));
    }

    /** AC4 — la part progressive restreint, et tire toujours les mêmes. */
    public function test_la_part_progressive_restreint_et_tire_toujours_les_memes(): void
    {
        $agents = collect(range(1, 200))->map(fn () => $this->agent($this->dakar));
        $autres = collect(range(1, 20))->map(fn () => User::factory()->create());
        $annonce = $this->annonce(['roles' => ['agent'], 'rollout_percentage' => 50]);

        $premiere = $agents->filter(fn (User $u) => $this->atteint($annonce, $u))->pluck('id')->all();
        $seconde = $agents->filter(fn (User $u) => $this->atteint($annonce->fresh(), $u))->pluck('id')->all();

        $this->assertGreaterThanOrEqual(70, count($premiere));
        $this->assertLessThanOrEqual(130, count($premiere));
        $this->assertSame($premiere, $seconde);
        $this->assertSame([], $autres->filter(fn (User $u) => $this->atteint($annonce, $u))->all(), 'une part n\'élargit jamais le public');
    }

    /** AC4 bis — `null`, `0`, `100` : la part ne restreint rien. */
    public function test_une_part_absente_nulle_ou_pleine_ne_restreint_rien(): void
    {
        $agents = collect(range(1, 30))->map(fn () => $this->agent($this->dakar));

        foreach ([[], ['rollout_percentage' => null], ['rollout_percentage' => 0], ['rollout_percentage' => 100]] as $part) {
            $annonce = $this->annonce(['roles' => ['agent'], ...$part]);
            foreach ($agents as $agent) {
                $this->assertTrue($this->atteint($annonce, $agent), 'part '.json_encode($part));
            }
        }
    }

    /**
     * AC5 — audience = diffusion : sur ~200 comptes variés et des segments de chaque forme,
     * `audience.count` égale le nombre de comptes pour lesquels `matches()` est vrai.
     */
    public function test_le_compte_d_audience_est_le_predicat_de_diffusion(): void
    {
        $this->univers();
        $this->actingAsRole('super_admin');

        $segments = [
            'vide' => [],
            'rôles' => ['roles' => ['agent', 'agency_admin']],
            'rôle sans agence' => ['roles' => ['service_provider', 'super_admin']],
            'critère' => ['audiences' => ['tenants']],
            'critère clients' => ['audiences' => ['clients']],
            'rôle et critère' => ['roles' => ['owner'], 'audiences' => ['clients']],
            'agence' => ['agency_ids' => [$this->dakar->id]],
            'agence et critère' => ['audiences' => ['tenants', 'clients'], 'agency_ids' => [$this->teranga->id]],
            'agence et rôle sans agence' => ['roles' => ['customer'], 'agency_ids' => [$this->dakar->id]],
            'part' => ['rollout_percentage' => 40],
            'part et rôle' => ['roles' => ['agent'], 'rollout_percentage' => 60],
        ];

        $comptes = User::query()->get();
        $this->assertGreaterThanOrEqual(200, $comptes->count());

        foreach ($segments as $nom => $segment) {
            $annonce = $this->annonce($segment);
            $attendu = $comptes->filter(fn (User $u) => $this->atteint($annonce, $u))->count();

            $reponse = $this->postJson('/api/admin/announcements/audience', ['segment' => $segment, 'announcement_id' => $annonce->id])
                ->assertOk()
                ->assertJsonStructure(['data' => ['count', 'public_count', 'exact', 'computed_at']]);

            $this->assertSame($attendu, $reponse->json('data.count'), "segment « {$nom} »");
            $this->assertTrue($reponse->json('data.exact'));
        }

        // La portée SQL contre les définitions PHP qu'elle reprend (`HasProfiles`) : un oracle indépendant.
        $oracle = [
            'agence' => [['agency_ids' => [$this->dakar->id]], fn (User $u) => in_array($this->dakar->id, $u->activeAgencyIds(), true)],
            'critère' => [['audiences' => ['tenants']], fn (User $u) => $u->hasActiveTenantLease()],
        ];
        // Chaque rôle, seul : la portée SQL contre `activeProfileTypes()` (statuts, révocation, suppression).
        foreach (['super_admin', 'agency_admin', 'agent', 'owner', 'service_provider', 'customer', 'tenant'] as $role) {
            $oracle["rôle {$role}"] = [['roles' => [$role]], fn (User $u) => in_array($role, $u->activeProfileTypes()->all(), true)];
        }
        foreach ($oracle as $nom => [$segment, $predicat]) {
            $attendu = $comptes->filter($predicat)->count();
            $this->assertSame($attendu, $this->postJson('/api/admin/announcements/audience', ['segment' => $segment])->json('data.count'), "oracle « {$nom} »");
            $this->assertGreaterThan(0, $attendu, "oracle « {$nom} » : l'univers doit porter au moins un cas");
        }
    }

    /** Sans annonce enregistrée, le compte d'une part est une estimation, et la réponse le dit. */
    public function test_sans_annonce_le_compte_d_une_part_est_dit_estime(): void
    {
        collect(range(1, 10))->each(fn () => $this->agent($this->dakar));
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/announcements/audience', ['segment' => ['roles' => ['agent'], 'rollout_percentage' => 50]])
            ->assertOk()
            ->assertJsonPath('data.public_count', 10)
            ->assertJsonPath('data.count', 5)
            ->assertJsonPath('data.exact', false);

        $this->postJson('/api/admin/announcements/audience', ['segment' => ['audiences' => ['inconnu']]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('segment.audiences.0');
    }

    /** La commande en lecture nomme les annonces dont le public change, et elles seules. */
    public function test_la_commande_liste_les_segments_combines(): void
    {
        $combinee = $this->annonce(['roles' => ['agent'], 'agency_ids' => [$this->dakar->id]]);
        // Sous l'ancien OU, 100 % élargissait à TOUT le monde ; désormais, aux seuls agents.
        $pleine = $this->annonce(['roles' => ['agent'], 'rollout_percentage' => 100]);
        $this->annonce(['audiences' => ['tenants']]);
        $this->annonce(['rollout_percentage' => 50]);

        $this->artisan('announcements:segments-combines')
            ->expectsTable(['id', 'titre', 'état', 'critères combinés'], [
                [$combinee->id, 'Panne Wave', 'live', 'roles + agency_ids'],
                [$pleine->id, 'Panne Wave', 'live', 'roles + rollout_percentage'],
            ])
            ->assertSuccessful();
    }

    /** Un univers de ~200 comptes, aux cas qui séparent une règle juste d'une règle approchée. */
    private function univers(): void
    {
        $landlord = User::factory()->create();
        for ($i = 0; $i < 200; $i++) {
            $u = User::factory()->create();
            $agence = $i % 2 === 0 ? $this->dakar : $this->teranga;
            $bien = $i % 2 === 0 ? $this->bienDakar : $this->bienTeranga;
            match ($i % 12) {
                0 => AgentProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $agence->id]),
                1 => AgentProfile::factory()->suspended()->create(['user_id' => $u->id, 'agency_id' => $agence->id]),
                2 => [
                    AgencyAdminProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $this->dakar->id]),
                    OwnerProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $this->teranga->id]),
                ],
                3 => $this->bail($u, $bien, LeaseStatus::Active, $landlord),
                4 => $this->bail($u, $bien, $i % 24 === 4 ? LeaseStatus::Terminating : LeaseStatus::Terminated, $landlord),
                5 => Booking::factory()->create([
                    'property_id' => $bien->id,
                    'customer_id' => Customer::factory()->create(['user_id' => $u->id])->id,
                    'created_by_id' => $landlord->id,
                ]),
                6 => PropertyVisit::factory()->create(['property_id' => $bien->id, 'visitor_id' => $u->id]),
                7 => ServiceProviderProfile::factory()->create(['user_id' => $u->id]),
                8 => [
                    AgentProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $this->dakar->id]),
                    AgentProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $this->teranga->id]),
                ],
                9 => $this->bail($u, $bien, LeaseStatus::Active, $landlord)->delete(),
                10 => match ($i) {
                    10 => PlatformProfile::factory()->create(['user_id' => $u->id, 'level' => PlatformProfileLevel::SuperAdmin]),
                    22 => PlatformProfile::factory()->create(['user_id' => $u->id, 'level' => PlatformProfileLevel::SuperAdmin, 'revoked_at' => now()]),
                    34 => PlatformProfile::factory()->create(['user_id' => $u->id, 'level' => PlatformProfileLevel::Support]),
                    default => Customer::factory()->create(['user_id' => null]),
                },
                11 => match ($i % 3) {
                    0 => OwnerProfile::factory()->inactive()->create(['user_id' => $u->id, 'agency_id' => $agence->id]),
                    1 => ServiceProviderProfile::factory()->create(['user_id' => $u->id, 'status' => 'suspended']),
                    default => AgentProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $agence->id])->delete(),
                },
                default => null,
            };
        }
    }

    private function bail(User $u, Property $bien, LeaseStatus $statut, ?User $landlord = null): Lease
    {
        return Lease::factory()->create([
            'property_id' => $bien->id,
            'landlord_id' => ($landlord ?? User::factory()->create())->id,
            'tenant_id' => Customer::factory()->create(['user_id' => $u->id])->id,
            'status' => $statut,
        ]);
    }

    private function locataire(Property $bien, LeaseStatus $statut): User
    {
        $u = User::factory()->create();
        $this->bail($u, $bien, $statut);

        return $u;
    }

    private function reservant(Property $bien): User
    {
        $u = User::factory()->create();
        Booking::factory()->create(['property_id' => $bien->id, 'customer_id' => Customer::factory()->create(['user_id' => $u->id])->id]);

        return $u;
    }

    private function agent(Agency $agence): User
    {
        $u = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $u->id, 'agency_id' => $agence->id]);

        return $u;
    }

    private function atteint(Announcement $annonce, User $user): bool
    {
        return app(AnnouncementResolver::class)->matches($annonce, $user);
    }

    /** @param  array<string,mixed>  $segment */
    private function annonce(array $segment): Announcement
    {
        return Announcement::query()->create([
            'title' => ['fr' => 'Panne Wave', 'en' => 'Wave outage'],
            'body' => ['fr' => 'Les paiements Wave sont suspendus.', 'en' => 'Wave payments are paused.'],
            'severity' => AnnouncementSeverity::Warning,
            'segment' => $segment,
            'starts_at' => now()->subMinute(),
            'ends_at' => now()->addDay(),
            'is_active' => true,
        ]);
    }
}
