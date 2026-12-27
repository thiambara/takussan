<?php

namespace Tests\Feature\Public;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PublicProfileTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_agent_profile_returns_contact_card_and_public_portfolio(): void
    {
        $agency = Agency::factory()->create(['name' => 'Takussan Prestige', 'slug' => 'takussan-prestige']);
        $agent = User::factory()->create([
            'username' => 'awa-diop',
            'first_name' => 'Awa',
            'last_name' => 'Diop',
            'email' => 'awa@example.test',
            'phone' => '+221771234567',
            // TCK-633 (lot C, tour 3) — le numéro n'est publié que VÉRIFIÉ (D10).
            'phone_verified_at' => now(),
        ]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);
        $publicProperty = Property::factory()->published()->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'title' => 'Villa publique',
        ]);
        Property::factory()->draft()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);

        $response = $this->getJson('/api/public/agents/awa-diop');

        $response->assertOk()
            ->assertJsonPath('data.slug', 'awa-diop')
            ->assertJsonPath('data.full_name', 'Awa Diop')
            // TCK-441 — l'adresse de CONNEXION n'est plus publiee ; le telephone, si.
            // La garde de non-regression complete vit dans AgentContactLeadTest.
            ->assertJsonMissingPath('data.email')
            ->assertJsonPath('data.phone', '+221771234567')
            ->assertJsonPath('data.agency.name', 'Takussan Prestige')
            ->assertJsonPath('data.portfolio_count', 1)
            ->assertJsonPath('data.portfolio.0.id', $publicProperty->id);
    }

    public function test_public_agent_profile_returns_404_for_inactive_user(): void
    {
        User::factory()->create([
            'username' => 'inactive-agent',
            'status' => UserStatus::Inactive,
        ]);

        $this->getJson('/api/public/agents/inactive-agent')->assertNotFound();
    }

    public function test_public_agency_profile_returns_active_agents_and_public_portfolio(): void
    {
        $agency = Agency::factory()->create(['name' => 'Sahel Homes', 'slug' => 'sahel-homes']);
        $activeAgent = User::factory()->create([
            'username' => 'moussa-agent',
            'first_name' => 'Moussa',
            'last_name' => 'Ndiaye',
            'status' => UserStatus::Active,
        ]);
        $inactiveAgent = User::factory()->create([
            'username' => 'blocked-agent',
            'status' => UserStatus::Blocked,
        ]);
        AgentProfile::factory()->create(['user_id' => $activeAgent->id, 'agency_id' => $agency->id]);
        AgentProfile::factory()->create(['user_id' => $inactiveAgent->id, 'agency_id' => $agency->id]);
        $publicProperty = Property::factory()->published()->create([
            'user_id' => $activeAgent->id,
            'agency_id' => $agency->id,
            'title' => 'Appartement vitrine',
        ]);
        Property::factory()->published()->create([
            'agency_id' => $agency->id,
            'visibility' => PropertyVisibility::Private,
        ]);

        $response = $this->getJson('/api/public/agencies/sahel-homes');

        $response->assertOk()
            ->assertJsonPath('data.slug', 'sahel-homes')
            ->assertJsonPath('data.name', 'Sahel Homes')
            ->assertJsonPath('data.agents.0.slug', 'moussa-agent')
            ->assertJsonCount(1, 'data.agents')
            ->assertJsonPath('data.portfolio_count', 1)
            ->assertJsonPath('data.portfolio.0.id', $publicProperty->id);
    }

    public function test_public_agency_team_leaves_out_publishers_without_agent_profile(): void
    {
        // TCK-276 listait dans l'équipe un user qui publie pour l'agence sans AgentProfile (un
        // bailleur qui confie son bien) ; TCK-2506 l'en retire : un particulier n'est pas exposé
        // dans l'équipe d'une agence dont il est client. Sa fiche reste joignable depuis son
        // annonce (`PublicDirectoryOwnerOptInTest`).
        $agency = Agency::factory()->create(['slug' => 'cooperative-imm']);
        $agent = User::factory()->create([
            'username' => 'aida-agent',
            'first_name' => 'Aïda',
            'last_name' => 'Sow',
            'status' => UserStatus::Active,
        ]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);

        $publisher = User::factory()->create([
            'username' => 'cheikh-owner',
            'first_name' => 'Cheikh',
            'last_name' => 'Diop',
            'status' => UserStatus::Active,
        ]);
        Property::factory()->published()->create([
            'user_id' => $publisher->id,
            'agency_id' => $agency->id,
            'title' => 'Villa à Saly',
        ]);

        $response = $this->getJson('/api/public/agencies/cooperative-imm');

        $response->assertOk()->assertJsonCount(1, 'data.agents');
        $slugs = collect($response->json('data.agents'))->pluck('slug')->all();
        $this->assertSame(['aida-agent'], $slugs);
        $this->assertNotContains('cheikh-owner', $slugs);
    }

    public function test_public_agency_profile_returns_404_for_unknown_slug(): void
    {
        $this->getJson('/api/public/agencies/unknown-agency')->assertNotFound();
    }

    public function test_public_agency_profile_exposes_contact_city_stats_and_reviews(): void
    {
        $agency = Agency::factory()->create([
            'slug' => 'baobab-immo',
            'email' => 'contact@baobab.test',
            'phone' => '+221338000000',
        ]);
        Address::factory()->create([
            'addressable_type' => Agency::class,
            'addressable_id' => $agency->id,
            'city' => 'Saint-Louis',
        ]);

        $author = User::factory()->create();

        $agent1 = User::factory()->create(['username' => 'a1', 'status' => UserStatus::Active]);
        $agent2 = User::factory()->create(['username' => 'a2', 'status' => UserStatus::Active]);
        AgentProfile::factory()->create([
            'user_id' => $agent1->id,
            'agency_id' => $agency->id,
            'specialty' => 'Résidentiel',
        ]);
        AgentProfile::factory()->create([
            'user_id' => $agent2->id,
            'agency_id' => $agency->id,
            'specialty' => 'Luxe',
        ]);

        // Agent 1 : 2 biens, dont 1 à Dakar / 1 à Saint-Louis
        $p1 = Property::factory()->published()->create([
            'user_id' => $agent1->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Rent,
        ]);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $p1->id,
            'city' => 'Dakar',
        ]);
        $p2 = Property::factory()->published()->create([
            'user_id' => $agent1->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Sale,
        ]);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $p2->id,
            'city' => 'Saint-Louis',
        ]);

        // Agent 2 : 1 bien
        $p3 = Property::factory()->published()->create([
            'user_id' => $agent2->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Rent,
        ]);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $p3->id,
            'city' => 'Dakar',
        ]);

        // Avis : 2 approuvés + 1 pending (à exclure)
        Review::factory()->create([
            'reviewable_type' => Agency::class,
            'reviewable_id' => $agency->id,
            'author_id' => $author->id,
            'rating' => 4,
            'is_approved' => true,
        ]);
        Review::factory()->create([
            'reviewable_type' => Agency::class,
            'reviewable_id' => $agency->id,
            'author_id' => $author->id,
            'rating' => 5,
            'is_approved' => true,
        ]);
        Review::factory()->create([
            'reviewable_type' => Agency::class,
            'reviewable_id' => $agency->id,
            'author_id' => $author->id,
            'rating' => 1,
            'is_approved' => false,
        ]);

        $response = $this->getJson('/api/public/agencies/baobab-immo');

        $response->assertOk()
            ->assertJsonPath('data.email', 'contact@baobab.test')
            ->assertJsonPath('data.phone', '+221338000000')
            ->assertJsonPath('data.city', 'Saint-Louis')
            ->assertJsonPath('data.stats.rent_count', 2)
            ->assertJsonPath('data.stats.sale_count', 1)
            ->assertJsonPath('data.stats.cities', 2)
            ->assertJsonPath('data.stats.agents', 2)
            ->assertJsonPath('data.reviews.count', 2)
            ->assertJsonPath('data.reviews.average', 4.5)
            ->assertJsonCount(2, 'data.reviews.recent');

        // Agents enrichis : specialty + portfolio_count
        $agentsPayload = collect($response->json('data.agents'))->keyBy('slug');
        $this->assertSame('Résidentiel', $agentsPayload['a1']['specialty']);
        $this->assertSame(2, $agentsPayload['a1']['portfolio_count']);
        $this->assertSame('Luxe', $agentsPayload['a2']['specialty']);
        $this->assertSame(1, $agentsPayload['a2']['portfolio_count']);
    }

    public function test_public_agent_profile_exposes_bio_city_specialty_and_reviews(): void
    {
        $agency = Agency::factory()->create(['slug' => 'thiossane-immo']);
        $agent = User::factory()->create([
            'username' => 'fatou-sow',
            'bio' => 'Spécialiste des villas neuves à Dakar et Saly.',
            'preferred_language' => 'fr',
            'status' => UserStatus::Active,
        ]);
        Address::factory()->create([
            'addressable_type' => User::class,
            'addressable_id' => $agent->id,
            'city' => 'Mbour',
        ]);
        AgentProfile::factory()->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'specialty' => 'Côtier',
            'hire_date' => now()->subYears(7)->subMonths(2),
        ]);

        $author = User::factory()->create();
        Review::factory()->create([
            'reviewable_type' => User::class,
            'reviewable_id' => $agent->id,
            'author_id' => $author->id,
            'rating' => 5,
            'is_approved' => true,
        ]);
        Review::factory()->create([
            'reviewable_type' => User::class,
            'reviewable_id' => $agent->id,
            'author_id' => $author->id,
            'rating' => 3,
            'is_approved' => false,
        ]);

        $p1 = Property::factory()->published()->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Rent,
        ]);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $p1->id,
            'city' => 'Saly',
        ]);

        $response = $this->getJson('/api/public/agents/fatou-sow');

        $response->assertOk()
            ->assertJsonPath('data.bio', 'Spécialiste des villas neuves à Dakar et Saly.')
            ->assertJsonPath('data.city', 'Mbour')
            ->assertJsonPath('data.preferred_language', 'fr')
            ->assertJsonPath('data.specialty', 'Côtier')
            // P384.02 (TCK-4084) — rien n'écrit `hire_date` : la fiche n'annonce plus d'ancienneté.
            ->assertJsonMissingPath('data.years_of_experience')
            ->assertJsonMissingPath('data.stats.years')
            ->assertJsonPath('data.stats.rent_count', 1)
            ->assertJsonPath('data.stats.sale_count', 0)
            ->assertJsonPath('data.stats.cities', 1)
            ->assertJsonPath('data.reviews.count', 1)
            ->assertJsonPath('data.reviews.average', 5)
            ->assertJsonCount(1, 'data.reviews.recent');
    }

    /**
     * TCK-1321 (P117.03) — les zones que l'agent saisit à l'assistant (`metadata.intervention_zones`)
     * s'affichent en lecture seule sur sa page publique, à côté de `specialty`.
     */
    public function test_public_agent_profile_exposes_intervention_zones(): void
    {
        $agency = Agency::factory()->create();
        $agent = User::factory()->create(['username' => 'moussa-fall', 'status' => UserStatus::Active]);
        AgentProfile::factory()->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'specialty' => 'Location',
            'metadata' => ['intervention_zones' => ['Plateau', 'Almadies']],
        ]);

        $this->getJson('/api/public/agents/moussa-fall')
            ->assertOk()
            ->assertJsonPath('data.specialty', 'Location')
            ->assertJsonPath('data.intervention_zones', ['Plateau', 'Almadies']);
    }

    /** P384.03 (TCK-4084) — sans adresse à elles, la personne et l'agence portent la ville de leurs annonces, comme à l'annuaire. */
    public function test_la_ville_d_une_fiche_vient_de_ses_annonces_quand_elle_n_a_pas_d_adresse(): void
    {
        $agency = Agency::factory()->create(['slug' => 'sans-adresse', 'is_verified' => true]);
        $agent = User::factory()->create(['username' => 'sans-adresse-agent', 'status' => UserStatus::Active]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);
        $bien = Property::factory()->published()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);
        Address::factory()->create(['addressable_type' => Property::class, 'addressable_id' => $bien->id, 'city' => 'Saly']);

        $this->getJson('/api/public/agents/sans-adresse-agent')->assertOk()->assertJsonPath('data.city', 'Saly');
        $this->getJson('/api/public/agencies/sans-adresse')->assertOk()->assertJsonPath('data.city', 'Saly');
    }

    public function test_public_agent_profile_handles_missing_profile_and_addresses(): void
    {
        // TCK-2506 — sans annonce publique ni profil d'agent, seule l'inscription à l'annuaire
        // donne une fiche : c'est elle qui rend ce compte vide joignable.
        $agent = User::factory()->create([
            'username' => 'no-profile',
            'status' => UserStatus::Active,
            'bio' => null,
            'listed_in_public_directory' => true,
        ]);

        $response = $this->getJson('/api/public/agents/no-profile');

        $response->assertOk()
            ->assertJsonPath('data.bio', null)
            ->assertJsonPath('data.city', null)
            ->assertJsonPath('data.specialty', null)
            ->assertJsonPath('data.intervention_zones', [])
            ->assertJsonPath('data.stats.rent_count', 0)
            ->assertJsonPath('data.stats.sale_count', 0)
            ->assertJsonPath('data.reviews.count', 0)
            ->assertJsonPath('data.reviews.average', null);
    }

    public function test_public_agency_stats_reflect_real_counts_beyond_portfolio_limit(): void
    {
        // TCK-276 — fix bug : les stats agence affichaient le compte de la
        // collection limitée (limit 48) au lieu du vrai COUNT DB. Conséquence :
        // un agent pouvait afficher "50 biens" alors que l'agence en montrait "48".
        $agency = Agency::factory()->create(['slug' => 'mega-agency']);
        $agent = User::factory()->create([
            'username' => 'super-agent',
            'status' => UserStatus::Active,
        ]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);

        // 50 biens à louer + 5 biens à vendre, tous publics et publiés.
        Property::factory()->published()->count(50)->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Rent,
        ]);
        Property::factory()->published()->count(5)->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Sale,
        ]);

        $response = $this->getJson('/api/public/agencies/mega-agency');

        $response->assertOk()
            // Vrais counts DB, pas dérivés de la collection capée à 48.
            ->assertJsonPath('data.stats.rent_count', 50)
            ->assertJsonPath('data.stats.sale_count', 5)
            ->assertJsonPath('data.portfolio_total', 55)
            // Portfolio affiché reste limité à 48 (1ère page).
            ->assertJsonCount(48, 'data.portfolio');

        // Cohérence : portfolio_count par agent ≥ ce qu'on voit dans la page 1.
        $agentsPayload = collect($response->json('data.agents'))->keyBy('slug');
        $this->assertSame(55, $agentsPayload['super-agent']['portfolio_count']);
    }

    public function test_public_agent_stats_reflect_real_counts_beyond_portfolio_limit(): void
    {
        $agency = Agency::factory()->create(['slug' => 'host-agency']);
        $agent = User::factory()->create([
            'username' => 'prolific-agent',
            'status' => UserStatus::Active,
        ]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);

        Property::factory()->published()->count(40)->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Rent,
        ]);
        Property::factory()->published()->count(10)->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Sale,
        ]);

        $response = $this->getJson('/api/public/agents/prolific-agent');

        $response->assertOk()
            ->assertJsonPath('data.stats.rent_count', 40)
            ->assertJsonPath('data.stats.sale_count', 10)
            ->assertJsonPath('data.portfolio_total', 50)
            ->assertJsonCount(24, 'data.portfolio'); // 1ère page limitée à 24
    }

    public function test_public_agent_properties_endpoint_paginates(): void
    {
        $agency = Agency::factory()->create(['slug' => 'paginated-agency']);
        $agent = User::factory()->create([
            'username' => 'paginated-agent',
            'status' => UserStatus::Active,
        ]);
        Property::factory()->published()->count(30)->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
        ]);

        $page1 = $this->getJson('/api/public/agents/paginated-agent/properties?page=1&per_page=24');
        $page1->assertOk()
            ->assertJsonCount(24, 'data')
            ->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.total', 30);

        $page2 = $this->getJson('/api/public/agents/paginated-agent/properties?page=2&per_page=24');
        $page2->assertOk()
            ->assertJsonCount(6, 'data')
            ->assertJsonPath('meta.current_page', 2);
    }

    public function test_public_agency_properties_endpoint_paginates(): void
    {
        $agency = Agency::factory()->create(['slug' => 'paginated-agency-2']);
        $agent = User::factory()->create(['status' => UserStatus::Active]);
        Property::factory()->published()->count(30)->create([
            'user_id' => $agent->id,
            'agency_id' => $agency->id,
        ]);

        $response = $this->getJson('/api/public/agencies/paginated-agency-2/properties?page=2&per_page=24');

        $response->assertOk()
            ->assertJsonCount(6, 'data')
            ->assertJsonPath('meta.current_page', 2)
            ->assertJsonPath('meta.total', 30);
    }

    /**
     * TCK-1079 (P85.06, ex-`PublicAgencyIsVerifiedTest`, versé par TCK-3017) — la fiche publique d'agence sert
     * `is_verified`, comme l'annuaire. Les deux valeurs sont éprouvées : une clé figée rougit.
     */
    public function test_la_fiche_sert_l_etat_verifie_de_l_agence(): void
    {
        foreach (['agence-verifiee' => true, 'agence-non-verifiee' => false] as $slug => $verifiee) {
            $agence = Agency::factory()->create([
                'slug' => $slug,
                'status' => AgencyStatus::Active,
                'is_verified' => $verifiee,
            ]);
            Property::factory()->published()->create(['agency_id' => $agence->id]);

            $this->getJson('/api/public/agencies/'.$slug)
                ->assertOk()
                ->assertJsonPath('data.is_verified', $verifiee);
        }
    }

    /**
     * TCK-1076 (P85.01, ex-`PublicAgencyLogoTest`) — la fiche publique d'agence sert le logo que l'annuaire sert
     * déjà : les deux surfaces comparées, pour qu'une URL réécrite d'un seul côté rougisse.
     */
    private function agencePubliee(string $slug): Agency
    {
        $agence = Agency::factory()->create(['slug' => $slug, 'status' => AgencyStatus::Active]);
        Property::factory()->published()->create(['agency_id' => $agence->id]);

        return $agence;
    }

    public function test_la_fiche_sert_le_logo_de_la_collection_comme_l_annuaire(): void
    {
        $agence = $this->agencePubliee('agence-au-logo');
        $agence->addMedia(UploadedFile::fake()->image('logo.png', 240, 80))->toMediaCollection('logo');

        $fiche = $this->getJson('/api/public/agencies/agence-au-logo')->assertOk()->json('data.logo_url');

        $annuaire = collect($this->getJson('/api/public/agencies?per_page=48')->assertOk()->json('data'))
            ->firstWhere('slug', 'agence-au-logo');

        $this->assertNotNull($fiche);
        $this->assertStringContainsString('logo.png', $fiche);
        $this->assertSame($annuaire['logo_url'] ?? null, $fiche);
    }

    public function test_sans_logo_la_fiche_rend_null_et_non_une_chaine_vide(): void
    {
        $this->agencePubliee('agence-sans-logo');

        $this->getJson('/api/public/agencies/agence-sans-logo')
            ->assertOk()
            ->assertJsonPath('data.logo_url', null);
    }

    /**
     * TCK-2863 (ex-`PublicAvatarDeLaFicheTest`) — la fiche d'un agent et l'équipe d'une fiche d'agence servent
     * `User::avatarUrl()`, la miniature ; `$user->avatar_url` n'existe pas et rendait toujours `null`.
     */
    private function agentAvecPhoto(Agency $agence): User
    {
        Storage::fake((string) config('media-library.public_disk_name'));
        $agent = User::factory()->create(['username' => 'awa-photo', 'status' => UserStatus::Active]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agence->id]);
        $agent->addMedia(UploadedFile::fake()->image('avatar.jpg', 256, 256))->toMediaCollection('avatar');

        $attendue = $agent->fresh()->avatarUrl();
        $this->assertNotNull($attendue, 'la miniature de l\'avatar doit avoir été produite');

        return $agent;
    }

    public function test_la_fiche_publique_de_l_agent_sert_l_url_de_sa_photo(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);
        $agent = $this->agentAvecPhoto($agence);

        $this->getJson('/api/public/agents/awa-photo')
            ->assertOk()
            ->assertJsonPath('data.avatar_url', $agent->fresh()->avatarUrl());
    }

    public function test_l_equipe_de_la_fiche_d_agence_sert_l_url_de_la_photo(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active, 'slug' => 'sahel-photo']);
        $agent = $this->agentAvecPhoto($agence);

        $membre = collect($this->getJson('/api/public/agencies/sahel-photo')->assertOk()->json('data.agents'))
            ->firstWhere('id', $agent->id);
        $this->assertNotNull($membre);
        $this->assertSame($agent->fresh()->avatarUrl(), $membre['avatar_url']);
    }
}
