<?php

namespace Tests\Feature\Seo;

use App\Jobs\Property\RevalidatePublicPropertyPage;
use App\Models\Property;
use App\Services\Seo\IndexNow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as RequeteSortante;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * TCK-3021 (ADR-0141 § 4) — IndexNow ne part que de la production, et porte les trois langues.
 *
 * ⚠ Chaque cas « aucun appel » tient l'AUTRE garde ouverte : éteint avec l'origine de production,
 * allumé avec l'origine de préproduction. Sans cela, retirer une seule des deux gardes resterait
 * vert (l'autre suffirait à bloquer) — vérifié par ablation, garde par garde.
 */
class IndexNowTest extends TestCase
{
    use RefreshDatabase;

    private const CLE = 'cle-de-test-0123456789';

    private function configurer(bool $allume, string $origine, string $cle = self::CLE): void
    {
        config([
            'services.indexnow.enabled' => $allume,
            'services.indexnow.key' => $cle,
            'app.frontend_url' => $origine,
            // La revalidation du front éteinte : ce fichier ne compte que les appels à IndexNow.
            'services.public_cache.revalidate_url' => '',
            'services.public_cache.revalidate_secret' => '',
        ]);
    }

    /** AC3 — éteint, avec l'origine de production : rien ne part. */
    public function test_eteint_aucun_appel_meme_depuis_la_production(): void
    {
        $this->configurer(false, 'https://www.takussan.com');
        Http::fake();

        (new RevalidatePublicPropertyPage(['villa-ngor']))->handle();

        Http::assertNothingSent();
    }

    /** AC3 — allumé, depuis la préproduction : rien ne part. */
    public function test_allume_depuis_la_preproduction_aucun_appel(): void
    {
        $this->configurer(true, 'https://preview.takussan.com');
        Http::fake();

        (new RevalidatePublicPropertyPage(['villa-ngor']))->handle();

        Http::assertNothingSent();
    }

    /** L'origine se compare EXACTEMENT : ni sous-chaîne, ni suffixe, ni autre schéma. */
    public function test_une_origine_voisine_de_la_production_ne_notifie_pas(): void
    {
        foreach (['http://www.takussan.com', 'https://takussan.com', 'https://www.takussan.com.evil.test', 'https://preview.www.takussan.com', ''] as $origine) {
            $this->configurer(true, $origine);
            $this->assertFalse(app(IndexNow::class)->actif(), $origine);
        }
        // La barre finale, elle, n'est pas une autre origine.
        $this->configurer(true, 'https://www.takussan.com/');
        $this->assertTrue(app(IndexNow::class)->actif());
    }

    public function test_une_cle_absente_ou_mal_formee_ne_notifie_pas(): void
    {
        foreach (['', 'court', 'avec espace 123456', str_repeat('a', 129)] as $cle) {
            $this->configurer(true, 'https://www.takussan.com', $cle);
            $this->assertFalse(app(IndexNow::class)->actif(), $cle);
        }
    }

    /** AC3 — production : UN appel, les trois langues de chaque fiche, slug encodé. */
    public function test_production_un_seul_appel_portant_les_trois_langues(): void
    {
        $this->configurer(true, 'https://www.takussan.com');
        Http::fake(['api.indexnow.org/*' => Http::response(null, 202)]);

        (new RevalidatePublicPropertyPage(['villa-ngor', 'villa-ngor', 'studio&mermoz']))->handle();

        Http::assertSentCount(1);
        Http::assertSent(function (RequeteSortante $requete) {
            return $requete->url() === IndexNow::POINT_D_ENTREE
                && $requete->method() === 'POST'
                && $requete['host'] === 'www.takussan.com'
                && $requete['key'] === self::CLE
                && $requete['keyLocation'] === 'https://www.takussan.com/indexnow-key.txt'
                && $requete['urlList'] === [
                    'https://www.takussan.com/fr/properties/villa-ngor',
                    'https://www.takussan.com/en/properties/villa-ngor',
                    'https://www.takussan.com/wo/properties/villa-ngor',
                    'https://www.takussan.com/fr/properties/studio%26mermoz',
                    'https://www.takussan.com/en/properties/studio%26mermoz',
                    'https://www.takussan.com/wo/properties/studio%26mermoz',
                ];
        });
    }

    /** AC3 de bout en bout — une MODIFICATION de bien, par la file réelle et l'observateur. */
    public function test_modifier_un_bien_notifie_en_production_et_seulement_la(): void
    {
        config(['queue.default' => 'sync']);
        $property = Property::factory()->published()->create();

        $this->configurer(true, 'https://preview.takussan.com');
        Http::fake(['api.indexnow.org/*' => Http::response(null, 200)]);
        $property->update(['price' => 111_111]);
        Http::assertNothingSent();

        $this->configurer(true, 'https://www.takussan.com');
        $property->update(['price' => 222_222]);
        Http::assertSentCount(1);
        Http::assertSent(fn (RequeteSortante $r) => in_array(
            'https://www.takussan.com/wo/properties/'.rawurlencode($property->slug),
            $r['urlList'],
            true,
        ));
    }

    /** Le protocole plafonne à 10 000 URL par requête : 3 334 fiches × 3 langues = 2 lots. */
    public function test_au_dela_de_10000_url_les_lots_sont_decoupes(): void
    {
        $this->configurer(true, 'https://www.takussan.com');
        Http::fake(['api.indexnow.org/*' => Http::response(null, 200)]);

        $slugs = array_map(fn (int $i) => "bien-{$i}", range(1, 3334));
        $envoyees = app(IndexNow::class)->notifierFiches($slugs);

        $this->assertSame(2, $envoyees);
        Http::assertSentCount(2);
        Http::assertSent(fn (RequeteSortante $r) => count($r['urlList']) === 10_000);
        Http::assertSent(fn (RequeteSortante $r) => count($r['urlList']) === 2);
    }

    /** Un refus d'IndexNow ne fait pas échouer le job : il rejouerait la revalidation sur un 429. */
    public function test_un_refus_d_indexnow_ne_leve_pas(): void
    {
        $this->configurer(true, 'https://www.takussan.com');
        Http::fake(['api.indexnow.org/*' => Http::response(null, 429)]);

        (new RevalidatePublicPropertyPage(['villa-ngor']))->handle();

        Http::assertSentCount(1);
    }

    /** La revalidation du front et IndexNow, toutes deux configurées : deux appels, le front d'abord. */
    public function test_la_revalidation_precede_la_notification(): void
    {
        $this->configurer(true, 'https://www.takussan.com');
        config([
            'services.public_cache.revalidate_url' => 'https://front.test/api/revalidation/fiche',
            'services.public_cache.revalidate_secret' => 'secret-de-test',
        ]);
        Http::fake([
            'front.test/*' => Http::response(['revalidated' => 1]),
            'api.indexnow.org/*' => Http::response(null, 200),
        ]);

        (new RevalidatePublicPropertyPage(['villa-ngor']))->handle();

        $urls = Http::recorded()->map(fn ($paire) => $paire[0]->url())->values()->all();
        $this->assertSame(['https://front.test/api/revalidation/fiche', IndexNow::POINT_D_ENTREE], $urls);
    }
}
