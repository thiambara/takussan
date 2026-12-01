<?php

namespace Tests\Feature\Search;

use App\Models\Property;
use App\Models\SearchQueryStat;
use App\Services\Search\SearchJournal;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\InteractsWithMeilisearch;
use Tests\TestCase;

/**
 * TCK-2472 (ADR-0088 §3) — la recherche publique des biens est la seule source du journal : la page 1 d'une recherche
 * validée. Ni la page 2, ni la rangée « À vendre » de l'accueil (`placements=false`), ni la route des suggestions.
 *
 * TCK-3019 (ADR-0088 § 8, amendement du 2026-11-29) — la recherche ne journalise plus au service : sa réponse porte
 * `meta.journal`, un jeton signé qui ne dépend que de son contenu, et c'est la DÉCLARATION du navigateur
 * (`POST /api/public/properties/search-journal`) qui journalise, avec l'IP et l'agent de celui-ci. 204 toujours.
 */
class SearchJournalPublicSearchTest extends TestCase
{
    use InteractsWithMeilisearch;
    use RefreshDatabase;

    private const NAVIGATEUR = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setTime(10, 30, 15));
        Property::factory()->count(3)->published()->create(['contract_type' => 'rent']);
        $this->indexProperties();
    }

    public function test_la_page_1_porte_un_jeton_que_la_declaration_journalise_et_la_page_2_n_en_porte_pas(): void
    {
        $jeton = $this->jeton('q=&contract_type=rent&per_page=2');
        $this->assertSame(0, SearchQueryStat::query()->count(), 'la recherche servie n’écrit rien');

        $this->declarer($jeton)->assertNoContent();

        $ligne = SearchQueryStat::query()->sole();
        $this->assertSame(['contract_type' => 'rent'], $ligne->criteria);
        $this->assertNull($ligne->normalized_query);
        $this->assertSame(1, $ligne->searches_count);
        $this->assertSame(1, $ligne->distinct_visitors);
        $this->assertSame(3, $ligne->last_results_count);

        $this->chercher('contract_type=rent&per_page=2&page=2')->assertOk()
            ->assertJsonPath('meta.current_page', 2)
            ->assertJsonMissingPath('meta.journal');
    }

    /** La recherche servie ne journalise plus rien, même après la réponse (plus de `defer`). */
    public function test_la_recherche_servie_ne_journalise_plus_au_service(): void
    {
        $kernel = $this->app->make(HttpKernel::class);
        $request = Request::create('/api/public/properties/search?q=villa', 'GET', server: [
            'REMOTE_ADDR' => '198.51.100.5', 'HTTP_ACCEPT' => 'application/json', 'HTTP_USER_AGENT' => self::NAVIGATEUR,
        ]);

        $response = $kernel->handle($request);
        $kernel->terminate($request, $response);

        $this->assertSame(200, $response->getStatusCode());
        $this->assertIsString(json_decode((string) $response->getContent(), true)['meta']['journal'] ?? null);
        $this->assertSame(0, SearchQueryStat::query()->count());
        $this->assertSame(0, DB::table('search_query_visitors')->count());
    }

    /** La réponse ne dépend d'aucun en-tête du visiteur : deux visiteurs reçoivent le même corps, jeton compris. */
    public function test_deux_visiteurs_recoivent_la_meme_reponse_et_le_meme_jeton(): void
    {
        $a = $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.4'])->withHeader('User-Agent', self::NAVIGATEUR)
            ->getJson('/api/public/properties/search?city=Dakar&contract_type=rent')->assertOk();
        $b = $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.77'])->withHeader('User-Agent', 'Googlebot/2.1')
            ->getJson('/api/public/properties/search?city=Dakar&contract_type=rent')->assertOk();

        $this->assertIsString($a->json('meta.journal'));
        $this->assertSame($a->getContent(), $b->getContent());
    }

    public function test_une_recherche_sans_resultat_est_comptee(): void
    {
        $this->declarer($this->jeton('q=chateau&contract_type=sale', total: 0));

        $ligne = SearchQueryStat::query()->sole();
        $this->assertSame('chateau', $ligne->normalized_query);
        $this->assertSame(1, $ligne->zero_results_count);
    }

    /** Une recherche servie par le repli élargi (ADR-0024) n'a rien trouvé telle quelle : comptée sans résultat. */
    public function test_une_recherche_elargie_est_comptee_sans_resultat(): void
    {
        Property::factory()->published()->create(['title' => 'Villa Portudal bord de mer', 'contract_type' => 'sale']);
        $this->indexProperties();

        $reponse = $this->chercher('q='.rawurlencode('portudal zorglubique'))->assertOk()
            ->assertJsonPath('search.strategy', 'widened')
            ->assertJsonPath('meta.total', 1);
        $this->declarer($reponse->json('meta.journal'));

        $ligne = SearchQueryStat::query()->sole();
        $this->assertSame(0, $ligne->last_results_count);
        $this->assertSame(1, $ligne->zero_results_count);
    }

    /** AC1 de TCK-2472, par la route — une saisie avec un numéro ne porte aucun jeton. */
    public function test_une_saisie_avec_un_numero_ne_porte_aucun_jeton(): void
    {
        $this->chercher('q='.rawurlencode('appart 77 123 45 67'))->assertOk()->assertJsonMissingPath('meta.journal');
        $this->chercher('city='.rawurlencode('awa.diop gmail.com'))->assertOk()->assertJsonMissingPath('meta.journal');
    }

    public function test_la_rangee_de_l_accueil_la_liste_nue_et_la_suggestion_ne_portent_rien(): void
    {
        $this->chercher('contract_type=rent&per_page=6&placements=false')->assertOk()->assertJsonMissingPath('meta.journal');
        $this->chercher('per_page=6')->assertOk()->assertJsonMissingPath('meta.journal');
        $this->getJson('/api/search/suggest?q=villa')->assertOk();

        $this->assertSame(0, SearchQueryStat::query()->count());
    }

    /** Un jeton altéré, d'une autre clé, expiré, du futur ou illisible : 204, et rien n'est journalisé. */
    public function test_un_jeton_faux_ne_journalise_rien_et_rend_204(): void
    {
        $jeton = $this->jeton('city=Dakar&contract_type=rent', total: 0);
        [$charge, $signature] = explode('.', $jeton);
        $donnees = json_decode((string) base64_decode(strtr($charge, '-_', '+/')), true);

        $alteree = $this->encoder(['n' => 999] + $donnees);
        $faux = [
            'charge altérée, signature d’origine' => $alteree.'.'.$signature,
            'signé d’une autre clé' => $alteree.'.'.hash_hmac('sha256', 'journal-recherche|'.$alteree, 'une-autre-cle'),
            'signature tronquée' => $charge.'.'.substr($signature, 0, 63),
            'sans signature' => $charge,
            'illisible' => 'n’importe quoi',
            'tableau' => ['x'],
        ];
        foreach ($faux as $nom => $valeur) {
            $this->post('/api/public/properties/search-journal', ['jeton' => $valeur], ['User-Agent' => self::NAVIGATEUR])
                ->assertNoContent();
            $this->assertSame(0, SearchQueryStat::query()->count(), $nom);
        }
        $this->post('/api/public/properties/search-journal', [], ['User-Agent' => self::NAVIGATEUR])->assertNoContent();

        $this->travel(SearchJournal::TOKEN_MAX_AGE_SECONDS + 61)->seconds();
        $this->declarer($jeton)->assertNoContent();
        $this->assertSame(0, SearchQueryStat::query()->count(), 'expiré');

        $this->travel(-SearchJournal::TOKEN_MAX_AGE_SECONDS - 61)->seconds();
        $this->declarer($jeton)->assertNoContent();
        $this->assertSame(1, SearchQueryStat::query()->count(), 'le même jeton, dans sa durée, compte');
    }

    public function test_un_jeton_emis_dans_le_futur_ne_compte_pas(): void
    {
        $this->travel(10)->minutes();
        $jeton = $this->jeton('city=Dakar');
        $this->travel(-10)->minutes();

        $this->declarer($jeton)->assertNoContent();
        $this->assertSame(0, SearchQueryStat::query()->count());
    }

    /** TCK-792 — un robot déclaré ne compte pas, sur l'agent de la DÉCLARATION. */
    public function test_un_robot_declare_ne_compte_pas(): void
    {
        $jeton = $this->jeton('city=Dakar&contract_type=rent');

        foreach (['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'curl/8.4.0', 'HeadlessChrome/120'] as $robot) {
            $this->declarer($jeton, agent: $robot)->assertNoContent();
        }
        $this->assertSame(0, SearchQueryStat::query()->count());

        $this->declarer($jeton)->assertNoContent();
        $this->assertSame(1, SearchQueryStat::query()->sole()->distinct_visitors);
    }

    /** ADR-0088 § 2 et § 8 — un jeton rejoué depuis une même IP compte des recherches, mais un seul visiteur. */
    public function test_deux_declarations_du_meme_jeton_depuis_une_ip_font_un_seul_visiteur(): void
    {
        $jeton = $this->jeton('city=Dakar&contract_type=rent');

        $this->declarer($jeton, ip: '198.51.100.9');
        $this->declarer($jeton, ip: '198.51.100.9');
        $ligne = SearchQueryStat::query()->sole();
        $this->assertSame(2, $ligne->searches_count);
        $this->assertSame(1, $ligne->distinct_visitors);
        $this->assertSame(1, $ligne->distinct_networks);

        $this->declarer($jeton, ip: '203.0.113.20');
        $ligne->refresh();
        $this->assertSame(2, $ligne->distinct_visitors);
        $this->assertSame(2, $ligne->distinct_networks);
    }

    /**
     * AC4 — la ligne déclarée est celle qu'écrivait le service : même clé d'agrégation, même forme. Une déclaration et
     * un `record()` direct des mêmes paramètres tombent sur UNE ligne, que la console (`zeroResultDemand`) lit.
     */
    public function test_la_declaration_ecrit_la_meme_ligne_que_le_journal_d_avant(): void
    {
        $params = 'q='.rawurlencode('Villa  Piscine').'&cities='.rawurlencode('Thiès,Dakar').'&type=villa,house&furnished=1&price_max=150000';
        $this->declarer($this->jeton($params, total: 0));

        $avant = Request::create('/', 'GET', server: ['REMOTE_ADDR' => '198.51.100.4', 'HTTP_USER_AGENT' => self::NAVIGATEUR]);
        app(SearchJournal::class)->record($avant, 'Villa  Piscine', [
            'cities' => 'Thiès,Dakar', 'type' => 'villa,house', 'furnished' => '1', 'price_max' => '150000',
        ], 0);

        $ligne = SearchQueryStat::query()->sole();
        $this->assertSame(2, $ligne->searches_count);
        $this->assertSame(1, $ligne->distinct_visitors);
        $this->assertSame('villa piscine', $ligne->normalized_query);
        $criteres = $ligne->criteria;
        ksort($criteres); // `jsonb` range ses clés à sa façon
        $this->assertSame(['cities' => 'Dakar,Thiès', 'furnished' => true, 'price_max' => 150000, 'type' => 'house,villa'], $criteres);
        $this->assertSame('villa piscine', app(SearchJournal::class)->zeroResultDemand(30)[0]['normalized_query']);
    }

    private function chercher(string $query): TestResponse
    {
        return $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.4'])
            ->withHeader('User-Agent', self::NAVIGATEUR)
            ->getJson('/api/public/properties/search?'.$query);
    }

    private function jeton(string $query, ?int $total = null): string
    {
        $reponse = $this->chercher($query)->assertOk();
        if ($total !== null) {
            $reponse->assertJsonPath('meta.total', $total);
        }
        $jeton = $reponse->json('meta.journal');
        $this->assertIsString($jeton, $query);

        return $jeton;
    }

    private function declarer(string $jeton, string $ip = '198.51.100.4', string $agent = self::NAVIGATEUR): TestResponse
    {
        return $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->post('/api/public/properties/search-journal', ['jeton' => $jeton], ['User-Agent' => $agent]);
    }

    /** @param  array<string, mixed>  $donnees */
    private function encoder(array $donnees): string
    {
        return rtrim(strtr(base64_encode((string) json_encode($donnees)), '+/', '-_'), '=');
    }
}
