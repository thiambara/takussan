<?php

namespace Tests\Feature\Places;

use App\Ai\Agents\PlaceTextDraft;
use App\Ai\Usages\PlaceTextDraftUsage;
use App\Models\Activity;
use App\Models\AiCall;
use App\Models\Enums\AiCallOutcome;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\MarketIndexSnapshot;
use App\Models\PlaceText;
use App\Models\User;
use App\Services\Ai\AiUsageRegistry;
use App\Services\Ai\PromptRepository;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Ai\SocleIaDEssai;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3027 (ADR-0141 § 5) — les textes d'un lieu dans la console super-admin : brouillon de l'IA (agent doublé,
 * passerelle, catalogue et prompt RÉELS), saisie, publication signée par l'appelant, dépublication, journal,
 * IndexNow. Et la frontière qui compte : **un brouillon n'est jamais servi par l'API publique**.
 */
class AdminPlaceTextTest extends TestCase
{
    use OperateursPlateforme, RefreshDatabase, SocleIaDEssai;

    private const CLE_INDEXNOW = 'cle-de-test-0123456789';

    private GeoCity $dakar;

    private GeoNeighborhood $mermoz;

    /** Les entrées reçues par le modèle doublé. @var list<string> */
    private array $entrees = [];

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        $this->freezeSecond();
        $this->installerSocleDEssai();
        config(['ai.roles.redaction' => [['provider' => 'anthropic', 'model' => 'modele-a', 'max_tokens' => 2000]]]);
        // Le catalogue et le prompt RÉELS : c'est l'usage livré qu'on éprouve.
        $this->app->instance(AiUsageRegistry::class, new AiUsageRegistry);
        $this->app->instance(PromptRepository::class, new PromptRepository);
        // IndexNow éteint par défaut ; les tests qui le comptent l'allument.
        config(['services.indexnow.enabled' => false, 'services.public_cache.revalidate_url' => '', 'services.public_cache.revalidate_secret' => '']);

        $region = GeoRegion::factory()->create(['slug' => 'dakar', 'name' => 'Dakar', 'code' => 'SN-DK']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->mermoz = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'mermoz', 'name' => 'Mermoz']);
    }

    private function url(string $suite = '', string $locale = 'fr', ?GeoNeighborhood $q = null): string
    {
        return '/api/admin/places/neighborhood/'.($q ?? $this->mermoz)->id."/texts/{$locale}{$suite}";
    }

    private function superAdmin(array $attributs = []): User
    {
        return $this->actingAsRole('super_admin', $attributs);
    }

    /** @param  array<string, mixed>|null  $sortie  ce que rend le modèle doublé */
    private function modele(?array $sortie = null): void
    {
        $this->entrees = [];
        PlaceTextDraft::fake(function (string $entree) use ($sortie) {
            $this->entrees[] = $entree;

            return $sortie ?? [
                'intro' => 'Mermoz, quartier de Dakar, compte aujourd\'hui des annonces en ligne sur Takussan.',
                'body' => "## Les annonces du quartier\n\nVoici les annonces en ligne à Mermoz.\n\n- Location\n- Vente",
            ];
        });
    }

    private function saisie(array $surcharge = []): array
    {
        return $surcharge + ['intro' => 'Chapeau relu.', 'body' => "## Vivre à Mermoz\n\nUn paragraphe. [Les annonces](/places/dakar/mermoz)", 'author_name' => 'Awa Ndiaye'] + $this->lu();
    }

    /** Ce que l'écran a lu avant d'écrire : la version enregistrée, ou rien (P330.06). */
    private function lu(string $locale = 'fr'): array
    {
        return ['updated_at' => PlaceText::query()->where('locale', $locale)->first()?->updated_at?->toIso8601String()];
    }

    /** Ce que le relecteur a lu : la version enregistrée, qu'il nomme en publiant. */
    private function vu(): array
    {
        return ['updated_at' => PlaceText::query()->orderByDesc('id')->first()?->updated_at?->toIso8601String() ?? 'aucun'];
    }

    private function publique(string $locale = 'fr'): array
    {
        return $this->getJson('/api/public/places/dakar/mermoz', ['Accept-Language' => $locale])->assertOk()->json('data');
    }

    private function indexNowAllume(): void
    {
        config([
            'services.indexnow.enabled' => true,
            'services.indexnow.key' => self::CLE_INDEXNOW,
            'app.frontend_url' => 'https://www.takussan.com',
        ]);
        Http::fake(['api.indexnow.org/*' => Http::response('', 200)]);
    }

    // ── AC1 — un brouillon n'est jamais servi ────────────────────────────────────────────────────

    public function test_ac1_un_brouillon_genere_n_est_pas_servi_par_l_api_publique(): void
    {
        $this->superAdmin();
        $this->modele();

        $this->postJson($this->url('/draft'), $this->lu())
            ->assertOk()
            ->assertJsonPath('data.text.status', 'draft')
            ->assertJsonPath('data.text.reviewed_by', null)
            ->assertJsonPath('data.text.published_at', null)
            ->assertJsonPath('data.text.author_name', 'Rédaction Takussan');

        $texte = PlaceText::query()->sole();
        $this->assertNull($texte->published_at);
        $this->assertNull($texte->reviewed_by_id);
        $this->assertSame(PlaceTextDraftUsage::KEY, AiCall::query()->sole()->usage_key);
        $this->assertSame(AiCallOutcome::Success, AiCall::query()->sole()->outcome);

        $page = $this->publique();
        $this->assertNull($page['text']);
        $this->assertFalse($page['indexable'], 'un brouillon ne rend pas la page indexable');
        $this->assertSame([], $this->getJson('/api/public/places')->assertOk()->json('data'), 'un brouillon ne fait pas entrer le lieu au sitemap');
    }

    public function test_ac1_un_brouillon_anglais_ne_masque_pas_le_francais_publie(): void
    {
        $relecteur = $this->superAdmin();
        PlaceText::factory()->forPlace($this->mermoz)->published($relecteur)->create(['locale' => 'fr', 'intro' => 'Intro fr publiée']);
        $this->modele();

        $this->postJson($this->url('/draft', 'en'), $this->lu('en'))->assertOk()->assertJsonPath('data.text.author_name', 'Takussan editorial team');

        $en = $this->publique('en');
        $this->assertSame('fr', $en['text']['locale']);
        $this->assertSame('Intro fr publiée', $en['text']['intro']);
    }

    public function test_ac1_une_saisie_qui_porte_publication_et_relecteur_ne_publie_rien(): void
    {
        $admin = $this->superAdmin();

        $this->putJson($this->url(), $this->saisie([
            'published_at' => now()->toIso8601String(),
            'reviewed_by_id' => $admin->id,
            'reviewed_at' => now()->toIso8601String(),
        ]))->assertOk()->assertJsonPath('data.text.status', 'draft');

        $this->assertNull(PlaceText::query()->sole()->published_at);
        $this->assertNull($this->publique()['text']);
    }

    /** Un texte PUBLIÉ dont on change le contenu repasse en brouillon : il n'est plus servi sous l'ancienne signature. */
    public function test_ac1_modifier_un_texte_publie_le_repasse_en_brouillon(): void
    {
        $admin = $this->superAdmin();
        PlaceText::factory()->forPlace($this->mermoz)->published($admin)->create();
        $this->assertNotNull($this->publique()['text']);

        $this->putJson($this->url(), $this->saisie(['intro' => 'Chapeau changé']))->assertOk()->assertJsonPath('data.text.status', 'draft');

        $texte = PlaceText::query()->sole();
        $this->assertNull($texte->published_at);
        $this->assertNull($texte->reviewed_by_id);
        $this->assertNull($texte->reviewed_at);
        $this->assertNull($this->publique()['text']);
        $this->assertSame('place_text_returned_to_draft', Activity::query()->where('log_name', 'Admin')->sole()->event);
    }

    public function test_ac1_un_brouillon_demande_sur_un_texte_publie_le_repasse_en_brouillon(): void
    {
        $admin = $this->superAdmin();
        PlaceText::factory()->forPlace($this->mermoz)->published($admin)->create(['author_name' => 'Awa Ndiaye']);
        $this->modele();

        $this->postJson($this->url('/draft'), $this->lu())->assertOk()->assertJsonPath('data.text.status', 'draft')->assertJsonPath('data.text.author_name', 'Awa Ndiaye');

        $this->assertNull($this->publique()['text']);
    }

    // ── AC2 — publier : servi, avec le relecteur et la date ──────────────────────────────────────

    public function test_ac2_publier_signe_au_nom_de_l_appelant_et_le_texte_est_servi(): void
    {
        $this->indexNowAllume();
        $admin = $this->superAdmin(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $this->putJson($this->url(), $this->saisie())->assertOk();

        $this->postJson($this->url('/publish'), $this->vu())
            ->assertOk()
            ->assertJsonPath('data.text.status', 'published')
            ->assertJsonPath('data.text.reviewed_by.id', $admin->id)
            ->assertJsonPath('data.text.reviewed_by.name', 'Awa Ndiaye');

        $texte = PlaceText::query()->sole();
        $this->assertSame($admin->id, (int) $texte->reviewed_by_id);
        $this->assertTrue($texte->reviewed_at->equalTo(now()));
        $this->assertTrue($texte->published_at->equalTo(now()));

        $page = $this->publique();
        $this->assertSame('Chapeau relu.', $page['text']['intro']);
        $this->assertSame('Awa Ndiaye', $page['text']['reviewed_by']);
        $this->assertSame('Awa Ndiaye', $page['text']['author_name']);
        $this->assertSame(now()->toIso8601String(), $page['text']['published_at']);
        $this->assertTrue($page['indexable']);

        $journal = Activity::query()->where('log_name', 'Admin')->sole();
        $this->assertSame('place_text_published', $journal->event);
        $this->assertSame($admin->id, (int) $journal->causer_id);
        $this->assertEquals(['place_type' => 'geo_neighborhood', 'place_id' => $this->mermoz->id, 'locale' => 'fr'], $journal->properties->only(['place_type', 'place_id', 'locale'])->all());

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $r) => $r->url() === 'https://api.indexnow.org/indexnow' && $r['urlList'] === [
            'https://www.takussan.com/fr/places/dakar/mermoz',
            'https://www.takussan.com/en/places/dakar/mermoz',
            'https://www.takussan.com/wo/places/dakar/mermoz',
        ]);
    }

    public function test_depublier_retire_le_texte_du_site_journalise_et_notifie(): void
    {
        $this->indexNowAllume();
        $admin = $this->superAdmin();
        PlaceText::factory()->forPlace($this->mermoz)->published($admin)->create();

        $this->postJson($this->url('/unpublish'))->assertOk()->assertJsonPath('data.text.status', 'draft')->assertJsonPath('data.text.reviewed_by', null);

        $this->assertNull($this->publique()['text']);
        $this->assertSame('place_text_unpublished', Activity::query()->where('log_name', 'Admin')->sole()->event);
        Http::assertSentCount(1);
    }

    public function test_les_transitions_impossibles_sont_refusees(): void
    {
        $this->superAdmin();
        $this->postJson($this->url('/publish'), $this->vu())->assertNotFound()->assertJsonPath('code', 'place_text.not_found');
        $this->postJson($this->url('/unpublish'))->assertNotFound();

        $this->putJson($this->url(), $this->saisie())->assertOk();
        $this->postJson($this->url('/unpublish'))->assertStatus(422)->assertJsonPath('code', 'place_text.not_published');
        $this->postJson($this->url('/publish'), $this->vu())->assertOk();
        $this->postJson($this->url('/publish'), $this->vu())->assertStatus(422)->assertJsonPath('code', 'place_text.already_published');
    }

    public function test_une_ville_a_ses_textes_et_son_chemin_public(): void
    {
        $this->superAdmin();
        $this->getJson("/api/admin/places/city/{$this->dakar->id}/texts/fr")
            ->assertOk()
            ->assertJsonPath('data.place.type', 'city')
            ->assertJsonPath('data.place.public_path', '/places/dakar')
            ->assertJsonPath('data.text', null);

        $this->putJson("/api/admin/places/city/{$this->dakar->id}/texts/fr", $this->saisie())->assertOk();
        $this->postJson("/api/admin/places/city/{$this->dakar->id}/texts/fr/publish", $this->vu())->assertOk();

        $this->assertSame('Chapeau relu.', $this->getJson('/api/public/places/dakar')->assertOk()->json('data.text.intro'));
    }

    // ── Le brouillon de l'IA : ce que le modèle reçoit, et ce qui est écrit ─────────────────────

    public function test_le_modele_ne_recoit_que_le_nom_la_ville_la_region_et_les_compteurs(): void
    {
        $this->superAdmin();
        $this->modele();

        $this->postJson($this->url('/draft'), $this->lu())->assertOk();

        $this->assertCount(1, $this->entrees);
        $entree = json_decode($this->entrees[0], true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame(['langue', 'lieu', 'annonces_en_ligne', 'prix'], array_keys($entree));
        $this->assertSame('fr', $entree['langue']);
        $this->assertSame(['type' => 'neighborhood', 'nom' => 'Mermoz', 'ville' => 'Dakar', 'region' => 'Dakar'], $entree['lieu']);
        $this->assertSame(['total', 'par_contrat'], array_keys($entree['annonces_en_ligne']));
        $this->assertSame(0, $entree['annonces_en_ligne']['total']);
        $this->assertNull($entree['prix'], 'aucun prix sans instantané publié de l\'indice');
    }

    public function test_le_brouillon_d_une_ville_ne_recoit_que_la_ville_et_ses_compteurs(): void
    {
        $this->superAdmin();
        $this->modele();

        $this->postJson("/api/admin/places/city/{$this->dakar->id}/texts/en/draft", $this->lu('en'))->assertOk();

        $entree = json_decode($this->entrees[0], true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame(['langue', 'lieu', 'annonces_en_ligne', 'prix'], array_keys($entree));
        $this->assertSame('en', $entree['langue']);
        $this->assertSame(['type' => 'city', 'nom' => 'Dakar', 'ville' => null, 'region' => 'Dakar'], $entree['lieu']);
    }

    /**
     * TCK-3032 — le brouillon lit les cases PUBLIÉES du dernier instantané du lieu, et elles seules : une case sous
     * le seuil n'entre pas dans le prompt, ni son chiffre ni sa taille d'échantillon.
     */
    public function test_le_modele_recoit_les_cases_publiees_du_dernier_instantane_et_jamais_une_case_sous_le_seuil(): void
    {
        $periode = now()->subMonthNoOverflow()->startOfMonth()->toDateString();
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published()->create([
            'period' => $periode, 'type_group' => 'apartment', 'median' => 350000, 'sample_size' => 14,
        ]);
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->create([ // sous le seuil
            'period' => $periode, 'type_group' => 'house', 'median' => 987654, 'sample_size' => 7,
        ]);
        // Un mois plus ancien, publié : il ne s'ajoute pas au dernier.
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published()->create([
            'period' => now()->subMonthsNoOverflow(2)->startOfMonth()->toDateString(), 'type_group' => 'land', 'median' => 111111,
        ]);
        // Une autre place : jamais lue.
        MarketIndexSnapshot::factory()->forPlace($this->dakar)->published()->create(['period' => $periode, 'median' => 222222]);

        $this->superAdmin();
        $this->modele();
        $this->postJson($this->url('/draft'), $this->lu())->assertOk();

        $brut = $this->entrees[0];
        $prix = json_decode($brut, true, flags: JSON_THROW_ON_ERROR)['prix'];
        $this->assertSame(substr($periode, 0, 7), $prix['periode']);
        $this->assertSame('XOF', $prix['devise']);
        $this->assertSame([[
            'contrat' => 'rent', 'type' => 'apartment', 'chambres' => null, 'mesure' => 'monthly_rent',
            'mediane' => 350000, 'annonces' => 14,
        ]], $prix['cases']);
        $prixBrut = (string) json_encode($prix);
        foreach (['987654', '"house"', '111111', '222222'] as $absent) {
            $this->assertStringNotContainsString($absent, $prixBrut, "{$absent} ne doit pas entrer dans les prix du prompt");
        }
        $this->assertStringNotContainsString('987654', $brut);
    }

    /**
     * TCK-3032 — le dernier instantané servi de l'indice (celui de `GET /api/public/market-index`) n'a, pour ce lieu,
     * que des cases sous le seuil : `prix` nul, jamais le chiffre du mois d'avant.
     */
    public function test_un_dernier_instantane_sans_case_publiee_donne_prix_nul(): void
    {
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published()->create([
            'period' => now()->subMonthsNoOverflow(2)->startOfMonth()->toDateString(), 'median' => 111111,
        ]);
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->create(['median' => 987654]); // dernier mois, sous le seuil
        MarketIndexSnapshot::factory()->forPlace($this->dakar)->published()->create(['median' => 333333]); // l'indice a ce mois-là

        $this->superAdmin();
        $this->modele();
        $this->postJson($this->url('/draft'), $this->lu())->assertOk();

        $this->assertNull(json_decode($this->entrees[0], true, flags: JSON_THROW_ON_ERROR)['prix']);
        $this->assertStringNotContainsString('987654', $this->entrees[0]);
        $this->assertStringNotContainsString('111111', $this->entrees[0]);
        $this->assertStringNotContainsString('333333', $this->entrees[0]);
    }

    // ── P330.06 — on n'écrit que sur la version lue ──────────────────────────────────────────────────

    public function test_enregistrer_sur_une_version_qui_a_change_est_refuse_puis_la_sienne_passe(): void
    {
        $this->superAdmin();
        $this->putJson($this->url(), $this->saisie())->assertOk();
        $lu = $this->lu();
        $this->travel(5)->seconds();
        $this->putJson($this->url(), $this->saisie(['intro' => 'Chapeau du collègue']))->assertOk();

        $this->putJson($this->url(), ['intro' => 'Le mien'] + $lu + $this->saisie())->assertStatus(409)->assertJsonPath('code', 'place_text.changed');
        $this->assertSame('Chapeau du collègue', PlaceText::query()->sole()->intro);

        // « Enregistrer la mienne » : la même saisie, avec la version qu'on vient de lire.
        $this->travel(5)->seconds();
        $this->putJson($this->url(), $this->saisie(['intro' => 'Le mien']))->assertOk()->assertJsonPath('data.text.intro', 'Le mien');
    }

    public function test_un_premier_texte_ecrit_entre_temps_et_une_version_tue_sont_refuses(): void
    {
        $this->superAdmin();
        $lu = $this->lu();
        $this->assertNull($lu['updated_at']);
        $this->putJson($this->url(), $this->saisie())->assertOk();

        $this->putJson($this->url(), $lu + $this->saisie())->assertStatus(409);
        $this->putJson($this->url(), array_diff_key($this->saisie(), ['updated_at' => 1]))->assertStatus(422)->assertJsonValidationErrors(['updated_at']);
        $this->postJson($this->url('/draft'))->assertStatus(422)->assertJsonValidationErrors(['updated_at']);
    }

    public function test_un_texte_enregistre_pendant_la_redaction_n_est_pas_remplace_par_le_brouillon(): void
    {
        $this->superAdmin();
        $this->putJson($this->url(), $this->saisie())->assertOk();
        PlaceTextDraft::fake(function () {
            $this->travel(5)->seconds();
            PlaceText::query()->sole()->update(['intro' => 'Écrit pendant la rédaction']);

            return ['intro' => 'Brouillon.', 'body' => 'Corps.'];
        });

        $this->postJson($this->url('/draft'), $this->lu())->assertStatus(409)->assertJsonPath('code', 'place_text.changed');

        $this->assertSame('Écrit pendant la rédaction', PlaceText::query()->sole()->intro);
    }

    public function test_un_brouillon_demande_sur_une_version_perimee_n_appelle_pas_le_modele(): void
    {
        $this->superAdmin();
        $this->modele();
        $this->putJson($this->url(), $this->saisie())->assertOk();

        $this->postJson($this->url('/draft'), ['updated_at' => null])->assertStatus(409);

        $this->assertSame([], $this->entrees);
    }

    /** On ne signe que la version lue : un texte remplacé depuis l'écran du relecteur ne se publie pas. */
    public function test_publier_une_version_qui_a_change_depuis_la_lecture_est_refuse(): void
    {
        $this->superAdmin();
        $this->putJson($this->url(), $this->saisie())->assertOk();
        $lu = $this->vu();
        $this->travel(5)->seconds();
        $this->putJson($this->url(), $this->saisie(['intro' => 'Remplacé dans un autre onglet']))->assertOk();

        $this->postJson($this->url('/publish'), $lu)->assertStatus(409)->assertJsonPath('code', 'place_text.changed');
        $this->postJson($this->url('/publish'))->assertStatus(422)->assertJsonValidationErrors(['updated_at']);

        $this->assertNull(PlaceText::query()->sole()->published_at);
        $this->assertNull($this->publique()['text']);
    }

    /** @return array<string, array{0: array<string, mixed>}> */
    public static function sortiesRefusees(): array
    {
        return [
            'HTML dans le corps' => [['intro' => 'Chapeau.', 'body' => "## Titre\n\n<script>x</script>"]],
            'lien externe' => [['intro' => 'Chapeau.', 'body' => '[ici](https://exemple.com)']],
            'chapeau trop long' => [['intro' => str_repeat('a', 321), 'body' => 'Corps.']],
            'corps absent' => [['intro' => 'Chapeau.']],
        ];
    }

    /** @param  array<string, mixed>  $sortie */
    #[DataProvider('sortiesRefusees')]
    public function test_une_sortie_du_modele_hors_format_n_est_pas_ecrite(array $sortie): void
    {
        $this->superAdmin();
        $this->modele($sortie);

        $this->postJson($this->url('/draft'), $this->lu())->assertStatus(422)->assertJsonPath('code', 'place_text.draft_invalid');

        $this->assertSame(0, PlaceText::query()->count());
    }

    public function test_sans_modele_affecte_le_brouillon_rend_503_et_n_ecrit_rien(): void
    {
        $this->superAdmin();
        config(['ai.roles.redaction' => []]);
        $this->modele();

        $this->postJson($this->url('/draft'), $this->lu())->assertStatus(503)->assertJsonPath('code', 'place_text.draft_unavailable');

        $this->assertSame([], $this->entrees);
        $this->assertSame(0, PlaceText::query()->count());
    }

    // ── La saisie : Markdown restreint ───────────────────────────────────────────────────────────

    /** @return array<string, array{0: string, 1: string}> */
    public static function corpsRefuses(): array
    {
        return [
            'HTML' => ['Un <a href="/x">lien</a>', 'html'],
            'commentaire HTML' => ['Texte <!-- caché -->', 'html'],
            'image' => ['![photo](/a.jpg)', 'image'],
            'titre de niveau 1' => ["# Mermoz\n\nTexte", 'heading'],
            'titre de niveau 4' => ['#### Détail', 'heading'],
            'lien externe' => ['[site](https://exemple.com)', 'external_link'],
            'lien protocole relatif' => ['[site](//exemple.com)', 'external_link'],
            'lien javascript' => ['[x](javascript:alert(1))', 'external_link'],
            'bloc de code' => ["```\ncode\n```", 'code'],
            'tableau' => ["| a | b |\n|---|---|", 'code'],
        ];
    }

    #[DataProvider('corpsRefuses')]
    public function test_un_corps_hors_du_markdown_restreint_est_refuse(string $corps, string $motif): void
    {
        $this->superAdmin();

        $this->putJson($this->url(), $this->saisie(['body' => $corps]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['body' => __('errors.place_text.markdown_'.$motif)]);
        $this->assertSame(0, PlaceText::query()->count());
    }

    public function test_titres_listes_gras_et_liens_internes_sont_admis(): void
    {
        $this->superAdmin();
        $corps = "## Vivre ici\n\n### Les annonces\n\nUn **paragraphe**.\n\n- un\n- deux\n\n1. premier\n\n[Annonces](/places/dakar/mermoz/rent)";

        $this->putJson($this->url(), $this->saisie(['body' => $corps]))->assertOk()->assertJsonPath('data.text.body', $corps);
    }

    public function test_le_chapeau_est_borne_a_320_caracteres(): void
    {
        $this->superAdmin();
        $this->putJson($this->url(), $this->saisie(['intro' => str_repeat('a', 321)]))->assertStatus(422)->assertJsonValidationErrors(['intro']);
        $this->putJson($this->url(), $this->saisie(['intro' => str_repeat('a', 320)]))->assertOk();
    }

    // ── Le lieu ──────────────────────────────────────────────────────────────────────────────────

    /** @return array<string, array{0: array<string, mixed>}> */
    public static function quartiersSansPage(): array
    {
        return [
            'en attente' => [['status' => ReferentialStatus::Pending]],
            'refusé' => [['status' => ReferentialStatus::Rejected]],
        ];
    }

    /** @param  array<string, mixed>  $attributs */
    #[DataProvider('quartiersSansPage')]
    public function test_un_quartier_sans_page_ne_recoit_pas_de_texte(array $attributs): void
    {
        $this->superAdmin();
        $q = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'autre', 'name' => 'Autre'] + $attributs);

        $this->getJson($this->url('', 'fr', $q))->assertStatus(422)->assertJsonPath('code', 'place_text.place_not_eligible');
        $this->putJson($this->url('', 'fr', $q), $this->saisie())->assertStatus(422);
    }

    public function test_un_quartier_fusionne_ne_recoit_pas_de_texte(): void
    {
        $this->superAdmin();
        $source = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'source', 'name' => 'Source', 'merged_into_id' => $this->mermoz->id]);

        $this->putJson($this->url('', 'fr', $source), $this->saisie())->assertStatus(422)->assertJsonPath('code', 'place_text.place_not_eligible');
    }

    public function test_pas_de_texte_wolof_ni_de_lieu_inconnu(): void
    {
        $this->superAdmin();
        $this->getJson($this->url('', 'wo'))->assertNotFound();
        $this->putJson($this->url('', 'wo'), $this->saisie())->assertNotFound();
        $this->getJson('/api/admin/places/region/1/texts/fr')->assertNotFound();
        $this->getJson('/api/admin/places/neighborhood/999999999/texts/fr')->assertNotFound();
    }

    // ── AC3 — sans la capacité, 403 sur chaque route ─────────────────────────────────────────────

    /** @return list<array{0: string, 1: string}> */
    private function routes(): array
    {
        return [
            ['GET', $this->url()],
            ['PUT', $this->url()],
            ['POST', $this->url('/draft')],
            ['POST', $this->url('/publish')],
            ['POST', $this->url('/unpublish')],
        ];
    }

    /** @return array<string, array{0: PlatformProfileLevel}> */
    public static function niveauxInferieurs(): array
    {
        return ['viewer' => [PlatformProfileLevel::Viewer], 'support' => [PlatformProfileLevel::Support]];
    }

    #[DataProvider('niveauxInferieurs')]
    public function test_ac3_un_operateur_sous_le_super_admin_recoit_403_sur_chaque_route(PlatformProfileLevel $niveau): void
    {
        PlaceText::factory()->forPlace($this->mermoz)->create();
        $this->agirEnOperateur($niveau);
        $this->modele();

        foreach ($this->routes() as [$methode, $url]) {
            $this->json($methode, $url, $this->saisie())->assertForbidden();
        }
        $this->assertSame([], $this->entrees, 'aucun appel au modèle');
        $this->assertNull(PlaceText::query()->sole()->published_at);
    }

    public function test_ac3_un_compte_d_agence_recoit_403_et_un_anonyme_401(): void
    {
        $this->actingAsRole('agency_admin');
        foreach ($this->routes() as [$methode, $url]) {
            $this->json($methode, $url, $this->saisie())->assertForbidden();
        }

        $this->app['auth']->forgetGuards();
        foreach ($this->routes() as [$methode, $url]) {
            $this->json($methode, $url, $this->saisie())->assertUnauthorized();
        }
        $this->assertSame(0, PlaceText::query()->count());
    }
}
