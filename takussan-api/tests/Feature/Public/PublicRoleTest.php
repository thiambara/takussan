<?php

namespace Tests\Feature\Public;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-573 — un propriétaire n'est jamais présenté comme agent immobilier.
 *
 * `/agents/{username}` est la fiche de toute personne publiée comme contact d'un bien (TCK-436,
 * option b) ; `properties.user_id` est le bailleur (TCK-142). Rien, dans la charge publique, ne
 * distinguait un propriétaire d'un agent : le front titrait donc « — Agent immobilier » la fiche
 * d'un propriétaire. `public_role` le dit, sur les trois surfaces qui listent des personnes.
 *
 * Chaque test crée les DEUX sortes de personnes et affirme les deux faits : un champ qui vaudrait
 * toujours `owner` (ou toujours `agent`) cocherait la moitié d'une assertion écrite pour une seule.
 */
class PublicRoleTest extends TestCase
{
    use RefreshDatabase;

    private function publieur(string $username, ?Agency $agence = null): User
    {
        $user = User::factory()->create([
            'username' => $username,
            'status' => UserStatus::Active,
        ]);

        $bien = Property::factory()->published()->create([
            'user_id' => $user->id,
            ...($agence !== null ? ['agency_id' => $agence->id] : []),
        ]);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $bien->id,
            'city' => 'Dakar',
        ]);

        return $user;
    }

    public function test_la_fiche_dit_owner_pour_un_proprietaire_et_agent_pour_un_agent(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);

        $proprietaire = $this->publieur('awa-proprietaire', $agence);
        OwnerProfile::factory()->create(['user_id' => $proprietaire->id, 'agency_id' => $agence->id]);

        $agent = $this->publieur('moussa-agent', $agence);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agence->id]);

        $this->getJson('/api/public/agents/awa-proprietaire')
            ->assertOk()
            ->assertJsonPath('data.public_role', 'owner');

        $this->getJson('/api/public/agents/moussa-agent')
            ->assertOk()
            ->assertJsonPath('data.public_role', 'agent');
    }

    public function test_un_profil_d_agent_ou_d_admin_suspendu_ne_fait_pas_un_agent_un_admin_actif_en_est_un(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);

        $suspendu = $this->publieur('agent-suspendu', $agence);
        AgentProfile::factory()->suspended()->create(['user_id' => $suspendu->id, 'agency_id' => $agence->id]);

        $admin = $this->publieur('admin-agence', $agence);
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);

        // TCK-586 — l'ancien courtier, sans agence : un profil hors de toute agence le présentait
        // en agent. Le profil a quitté le code (ADR-0030) ; reste un simple publieur.
        $this->publieur('courtier');

        // Le filtre `active()` vaut pour les DEUX profils d'agence : un admin suspendu n'exerce plus
        // (TCK-573, relevé par la vérification — le retirer côté admin laissait la suite verte).
        $adminSuspendu = $this->publieur('admin-suspendu', $agence);
        AgencyAdminProfile::factory()->suspended()->create(['user_id' => $adminSuspendu->id, 'agency_id' => $agence->id]);

        $this->getJson('/api/public/agents/agent-suspendu')->assertJsonPath('data.public_role', 'owner');
        $this->getJson('/api/public/agents/admin-suspendu')->assertJsonPath('data.public_role', 'owner');
        $this->getJson('/api/public/agents/admin-agence')->assertJsonPath('data.public_role', 'agent');
        $this->getJson('/api/public/agents/courtier')->assertJsonPath('data.public_role', 'owner');
    }

    /**
     * Seul le statut `active` fait un agent — pas « tout sauf `suspended` ». La vérification a
     * remplacé `active()` par `where('status', '!=', 'suspended')` : le test précédent restait
     * vert, et un profil `draft`, `inactive` ou un admin `archived` aurait été présenté comme
     * « Agent immobilier ».
     *
     * Les statuts sont tirés des ENUMS et non écrits à la main : un statut ajouté demain est
     * éprouvé sans qu'on pense à revenir ici.
     */
    public function test_tout_statut_de_profil_autre_qu_actif_presente_la_personne_en_proprietaire(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);
        $attendus = [];

        foreach (AgentProfileStatus::cases() as $statut) {
            if ($statut === AgentProfileStatus::Active) {
                continue;
            }
            $user = $this->publieur('agent-'.$statut->value, $agence);
            AgentProfile::factory()->create([
                'user_id' => $user->id,
                'agency_id' => $agence->id,
                'status' => $statut->value,
            ]);
            $attendus['agent-'.$statut->value] = 'owner';
        }

        foreach (AgencyAdminProfileStatus::cases() as $statut) {
            if ($statut === AgencyAdminProfileStatus::Active) {
                continue;
            }
            $user = $this->publieur('admin-'.$statut->value, $agence);
            AgencyAdminProfile::factory()->create([
                'user_id' => $user->id,
                'agency_id' => $agence->id,
                'status' => $statut->value,
            ]);
            $attendus['admin-'.$statut->value] = 'owner';
        }

        // Garde contre une boucle vide : draft, inactive, suspended + suspended, archived.
        $this->assertGreaterThanOrEqual(5, count($attendus));

        $obtenus = [];
        foreach (array_keys($attendus) as $slug) {
            $obtenus[$slug] = $this->getJson('/api/public/agents/'.$slug)->assertOk()->json('data.public_role');
        }

        $this->assertSame($attendus, $obtenus);
    }

    public function test_l_index_porte_le_role_de_chaque_ligne(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);

        $proprietaire = $this->publieur('index-proprietaire', $agence);
        OwnerProfile::factory()->create(['user_id' => $proprietaire->id, 'agency_id' => $agence->id]);
        // TCK-2506 — un propriétaire n'est à l'index que s'il l'a choisi.
        $proprietaire->forceFill(['listed_in_public_directory' => true])->save();

        $agent = $this->publieur('index-agent', $agence);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agence->id]);

        $roles = collect($this->getJson('/api/public/agents?per_page=48')->assertOk()->json('data'))
            ->pluck('public_role', 'slug')
            ->all();

        $this->assertSame('owner', $roles['index-proprietaire'] ?? null);
        $this->assertSame('agent', $roles['index-agent'] ?? null);
    }

    public function test_l_equipe_d_une_agence_distingue_les_proprietaires_et_ne_les_compte_pas_comme_agents(): void
    {
        $agence = Agency::factory()->create(['slug' => 'equipe-mixte', 'status' => AgencyStatus::Active]);

        $proprietaire = $this->publieur('equipe-proprietaire', $agence);
        OwnerProfile::factory()->create(['user_id' => $proprietaire->id, 'agency_id' => $agence->id]);

        $agent = User::factory()->create(['username' => 'equipe-agent', 'status' => UserStatus::Active]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agence->id]);

        $reponse = $this->getJson('/api/public/agencies/equipe-mixte')->assertOk();

        $roles = collect($reponse->json('data.agents'))->pluck('public_role', 'slug')->all();
        // TCK-2506 — le propriétaire a quitté l'équipe : elle ne liste plus que les agents, et la
        // statistique « Agents » (2 avant TCK-573) compte exactement ce qu'elle montre.
        $this->assertSame(['equipe-agent' => 'agent'], $roles);
        $reponse->assertJsonPath('data.stats.agents', 1)->assertJsonCount(1, 'data.agents');
    }

    /**
     * L'équipe juge le rôle par `rolesPublics()`, jamais par la seule présence d'un `AgentProfile`
     * rattaché à l'agence (reprise du 2026-09-24). Le test précédent n'éprouvait que « propriétaire
     * sans profil » et « agent actif » : la mutation
     * `'public_role' => $profile !== null ? 'agent' : 'owner'` le laissait vert — alors qu'elle
     * présente en agent un profil SUSPENDU (qui reste dans l'équipe : la liste des membres n'est
     * pas filtrée par statut) et en propriétaire un ADMIN d'agence actif, sans `AgentProfile`.
     *
     * TCK-586 — `equipe-courtier` reste, sans profil : un simple publieur sous l'enseigne, compté
     * en propriétaire. Il était compté en agent sur la foi d'un profil courtier (ADR-0030).
     */
    public function test_l_equipe_suit_la_regle_des_roles_publics_et_non_la_presence_d_un_profil_d_agent(): void
    {
        $agence = Agency::factory()->create(['slug' => 'equipe-statuts', 'status' => AgencyStatus::Active]);

        $suspendu = User::factory()->create(['username' => 'equipe-agent-suspendu', 'status' => UserStatus::Active]);
        AgentProfile::factory()->suspended()->create(['user_id' => $suspendu->id, 'agency_id' => $agence->id]);

        $admin = User::factory()->create(['username' => 'equipe-admin-actif', 'status' => UserStatus::Active]);
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);

        $this->publieur('equipe-courtier', $agence);

        $reponse = $this->getJson('/api/public/agencies/equipe-statuts')->assertOk();

        $roles = collect($reponse->json('data.agents'))->pluck('public_role', 'slug')->sortKeys()->all();
        // TCK-2506 — ce qui n'est pas `agent` quitte l'équipe : le profil suspendu et le publieur
        // n'y sont plus, l'admin actif (sans `AgentProfile`) y reste.
        $this->assertSame([
            'equipe-admin-actif' => 'agent',
        ], $roles);
        $reponse->assertJsonPath('data.stats.agents', 1);
    }

    /**
     * Sur la fiche d'une agence, « agent » veut dire agent DE CETTE AGENCE (reprise du 2026-09-24,
     * vérification adverse) : `rolesPublics()` compte un `AgentProfile` ou un `AgencyAdminProfile`
     * actif dans N'IMPORTE QUELLE agence. Une personne agent actif de l'agence B, qui publie sous
     * l'enseigne A un bien dont elle est le bailleur, était présentée en « agent » dans l'équipe de
     * A — et comptée dans sa statistique « Agents ». Sa propre fiche (`/agents/{slug}`), qui ne
     * parle d'aucune agence, continue de la dire agent.
     */
    public function test_un_agent_d_une_autre_agence_qui_publie_sous_l_enseigne_y_est_presente_en_proprietaire(): void
    {
        $agence = Agency::factory()->create(['slug' => 'equipe-enseigne-a', 'status' => AgencyStatus::Active]);
        $autre = Agency::factory()->create(['slug' => 'equipe-enseigne-b', 'status' => AgencyStatus::Active]);

        $agentAilleurs = $this->publieur('equipe-agent-de-b', $agence);
        AgentProfile::factory()->create(['user_id' => $agentAilleurs->id, 'agency_id' => $autre->id]);

        $adminAilleurs = $this->publieur('equipe-admin-de-b', $agence);
        AgencyAdminProfile::factory()->create(['user_id' => $adminAilleurs->id, 'agency_id' => $autre->id]);

        $agentIci = User::factory()->create(['username' => 'equipe-agent-de-a', 'status' => UserStatus::Active]);
        AgentProfile::factory()->create(['user_id' => $agentIci->id, 'agency_id' => $agence->id]);

        $reponse = $this->getJson('/api/public/agencies/equipe-enseigne-a')->assertOk();

        $roles = collect($reponse->json('data.agents'))->pluck('public_role', 'slug')->sortKeys()->all();
        // TCK-2506 — présentés en propriétaires ici, les agents de B quittent l'équipe de A.
        $this->assertSame([
            'equipe-agent-de-a' => 'agent',
        ], $roles);
        $reponse->assertJsonPath('data.stats.agents', 1);

        // Hors de toute agence, la personne reste ce qu'elle est : un agent immobilier.
        $this->getJson('/api/public/agents/equipe-agent-de-b')->assertJsonPath('data.public_role', 'agent');
    }

    /**
     * TCK-586 — sur la fiche d'un bien, `is_agent` veut dire agent DE L'AGENCE DU BIEN. Un
     * publieur sans profil d'agent dans cette agence — qu'il n'en ait aucun, ou qu'il soit agent
     * ailleurs — n'est pas présenté en agent. (Un profil courtier, hors de toute agence, suffisait.)
     */
    public function test_la_fiche_d_un_bien_ne_presente_pas_en_agent_un_publieur_sans_profil_d_agent_dans_l_agence(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);
        $autre = Agency::factory()->create(['status' => AgencyStatus::Active]);

        $nu = $this->publieur('publieur-sans-profil', $agence);
        $agentAilleurs = $this->publieur('publieur-agent-ailleurs', $agence);
        AgentProfile::factory()->create(['user_id' => $agentAilleurs->id, 'agency_id' => $autre->id]);
        $agentIci = $this->publieur('publieur-agent-ici', $agence);
        AgentProfile::factory()->create(['user_id' => $agentIci->id, 'agency_id' => $agence->id]);

        $attendus = [$nu->id => false, $agentAilleurs->id => false, $agentIci->id => true];
        $obtenus = [];
        foreach (array_keys($attendus) as $userId) {
            $slug = Property::query()->where('user_id', $userId)->value('slug');
            $obtenus[$userId] = $this->getJson('/api/public/properties/'.$slug)->assertOk()->json('data.owner.is_agent');
        }

        $this->assertSame($attendus, $obtenus);
    }

    /**
     * TCK-1077 (P85.02) — l'hôte d'un espace `individual` n'est pas un professionnel en exercice.
     *
     * « Publier » lui donne un `AgencyAdminProfile` actif sur son espace (`autoOnboard`), et
     * `rolesPublics()` comptait tout `AgencyAdminProfile` actif : l'hôte était dit « agent » sur
     * l'annuaire, sur sa fiche et dans l'équipe de son espace, compté dans `stats.agents`, quand la
     * fiche de son bien le disait déjà non-agent. `features.md` § 1.2 réserve « Agent immobilier »
     * au professionnel en exercice ; § 1.12 fait de l'espace celui d'un hôte solo.
     *
     * L'admin d'une agence `standard` reste un agent sur les trois surfaces : un filtre qui
     * dirait toujours `owner` rougit ici.
     */
    public function test_l_hote_d_un_espace_individual_est_presente_en_proprietaire_sur_les_trois_surfaces(): void
    {
        $espace = Agency::factory()->individual()->create(['slug' => 'espace-de-awa', 'status' => AgencyStatus::Active]);
        $hote = $this->publieur('awa-hote', $espace);
        AgencyAdminProfile::factory()->create(['user_id' => $hote->id, 'agency_id' => $espace->id]);
        OwnerProfile::factory()->create(['user_id' => $hote->id, 'agency_id' => $espace->id]);

        $agence = Agency::factory()->create(['slug' => 'agence-standard', 'status' => AgencyStatus::Active]);
        $admin = $this->publieur('moussa-admin', $agence);
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);

        $this->getJson('/api/public/agents/awa-hote')->assertOk()->assertJsonPath('data.public_role', 'owner');
        $this->getJson('/api/public/agents/moussa-admin')->assertOk()->assertJsonPath('data.public_role', 'agent');
        // TCK-2506 — l'hôte est un propriétaire : à l'index sur option seulement.
        $hote->forceFill(['listed_in_public_directory' => true])->save();

        $index = collect($this->getJson('/api/public/agents?per_page=48')->assertOk()->json('data'))
            ->pluck('public_role', 'slug')
            ->all();
        $this->assertSame('owner', $index['awa-hote'] ?? null);
        $this->assertSame('agent', $index['moussa-admin'] ?? null);

        // TCK-1313 (P85.04) — l'espace n'a plus de fiche d'agence : l'hôte n'y figure donc plus
        // en équipe, et sa propre fiche le dit propriétaire (ci-dessus).
        $this->getJson('/api/public/agencies/espace-de-awa')->assertNotFound();
        $this->getJson('/api/public/agencies/agence-standard')
            ->assertOk()
            ->assertJsonPath('data.agents.0.public_role', 'agent')
            ->assertJsonPath('data.stats.agents', 1);
    }

    /**
     * TCK-1077 — sur la fiche de son espace, un agent d'une agence `standard` qui y est l'hôte n'y
     * exerce pas : il y est présenté en propriétaire, et sa propre fiche le dit toujours agent. Le
     * rôle de l'équipe est la conjonction de la règle publique (ici `agent`, par son
     * `AgentProfile` ailleurs) et d'un profil professionnel dans CETTE agence.
     */
    public function test_un_agent_d_ailleurs_hote_d_un_espace_y_est_presente_en_proprietaire(): void
    {
        $espace = Agency::factory()->individual()->create(['slug' => 'espace-de-fatou', 'status' => AgencyStatus::Active]);
        $ailleurs = Agency::factory()->create(['status' => AgencyStatus::Active]);

        $hote = $this->publieur('fatou-hote', $espace);
        AgencyAdminProfile::factory()->create(['user_id' => $hote->id, 'agency_id' => $espace->id]);
        AgentProfile::factory()->create(['user_id' => $hote->id, 'agency_id' => $ailleurs->id]);

        // TCK-1313 (P85.04) — l'espace n'a plus de fiche d'agence où l'hôte serait présenté.
        $this->getJson('/api/public/agencies/espace-de-fatou')->assertNotFound();

        $this->getJson('/api/public/agents/fatou-hote')->assertJsonPath('data.public_role', 'agent');
    }

    /**
     * TCK-2506 (ex-`PublicAgencyTeamAgentsOnlyTest`, versé par TCK-3017) — « L'équipe » d'une fiche d'agence ne
     * liste que ses agents, et son compte est celui du bandeau (`stats.agents`) : un propriétaire qui publie
     * sous l'enseigne n'y paraît pas, même inscrit à l'annuaire.
     */
    public function test_l_equipe_ne_liste_que_les_agents_et_son_compte_est_celui_du_bandeau(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active, 'slug' => 'sahel-homes']);

        $agent = $this->publieur('moussa-agent', $agence);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agence->id]);

        $admin = User::factory()->create(['username' => 'admin-sahel', 'status' => UserStatus::Active]);
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);

        $proprietaire = $this->publieur('awa-proprietaire', $agence);
        OwnerProfile::factory()->create(['user_id' => $proprietaire->id, 'agency_id' => $agence->id]);

        // Même le choix de l'annuaire ne fait pas d'un propriétaire un membre de l'équipe.
        $optant = $this->publieur('fatou-sur-option', $agence);
        $optant->forceFill(['listed_in_public_directory' => true])->save();

        $reponse = $this->getJson('/api/public/agencies/sahel-homes')->assertOk();

        $ids = collect($reponse->json('data.agents'))->pluck('id')->sort()->values()->all();
        $this->assertSame(collect([$agent->id, $admin->id])->sort()->values()->all(), $ids);
        $this->assertSame(['agent'], array_values(array_unique(array_column($reponse->json('data.agents'), 'public_role'))));
        $reponse->assertJsonPath('data.stats.agents', 2);
    }

    /** TCK-2506 — un agent d'une autre agence qui publie ici en bailleur n'est pas de l'équipe. */
    public function test_un_agent_d_une_autre_agence_qui_publie_ici_en_bailleur_n_est_pas_de_l_equipe(): void
    {
        $ici = Agency::factory()->create(['status' => AgencyStatus::Active, 'slug' => 'ici']);
        $ailleurs = Agency::factory()->create(['status' => AgencyStatus::Active]);

        $bailleur = $this->publieur('agent-d-ailleurs', $ici);
        AgentProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $ailleurs->id]);

        $this->getJson('/api/public/agencies/ici')
            ->assertOk()
            ->assertJsonCount(0, 'data.agents')
            ->assertJsonPath('data.stats.agents', 0);
    }
}
