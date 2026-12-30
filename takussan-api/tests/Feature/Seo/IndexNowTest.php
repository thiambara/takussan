<?php

namespace Tests\Feature\Seo;

use App\Jobs\Property\RevalidatePublicPropertyPage;
use App\Models\Address;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use App\Services\Seo\IndexNow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as RequeteSortante;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FabriqueDemandesEtVisites;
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
    use FabriqueDemandesEtVisites;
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

        (new RevalidatePublicPropertyPage(['villa-ngor'], ['villa-ngor']))->handle();

        Http::assertNothingSent();
    }

    /** AC3 — allumé, depuis la préproduction : rien ne part. */
    public function test_allume_depuis_la_preproduction_aucun_appel(): void
    {
        $this->configurer(true, 'https://preview.takussan.com');
        Http::fake();

        (new RevalidatePublicPropertyPage(['villa-ngor'], ['villa-ngor']))->handle();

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

        (new RevalidatePublicPropertyPage(['villa-ngor', 'studio&mermoz'], ['villa-ngor', 'villa-ngor', 'studio&mermoz']))->handle();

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

        (new RevalidatePublicPropertyPage(['villa-ngor'], ['villa-ngor']))->handle();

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

        (new RevalidatePublicPropertyPage(['villa-ngor'], ['villa-ngor']))->handle();

        $urls = Http::recorded()->map(fn ($paire) => $paire[0]->url())->values()->all();
        $this->assertSame(['https://front.test/api/revalidation/fiche', IndexNow::POINT_D_ENTREE], $urls);
    }

    // ─── TCK-3296 (P256.04) — seule l'adresse d'un bien en ligne, ou qui l'était, part aux moteurs ───

    /** La production entière : front ET IndexNow configurés, file réelle, appels observés. */
    private function produire(): void
    {
        $this->configurer(true, IndexNow::ORIGINE_DE_PRODUCTION);
        config([
            'queue.default' => 'sync',
            'services.public_cache.revalidate_url' => 'https://front.test/api/revalidation/fiche',
            'services.public_cache.revalidate_secret' => 'secret-de-test',
        ]);
        Http::fake([
            'front.test/*' => Http::response(['revalidated' => 1]),
            'api.indexnow.org/*' => Http::response(null, 200),
        ]);
    }

    /** @return list<string> les slugs revalidés auprès du front, dans l'ordre des appels */
    private function slugsRevalides(): array
    {
        return Http::recorded(fn (RequeteSortante $r) => str_starts_with($r->url(), 'https://front.test/'))
            ->flatMap(fn ($paire) => json_decode($paire[0]->body(), true)['slugs'])->values()->all();
    }

    /** @return list<string> les slugs notifiés aux moteurs, un par fiche (l'URL française) */
    private function slugsNotifies(): array
    {
        $prefixe = IndexNow::ORIGINE_DE_PRODUCTION.'/fr/properties/';

        return Http::recorded(fn (RequeteSortante $r) => $r->url() === IndexNow::POINT_D_ENTREE)
            ->flatMap(fn ($paire) => $paire[0]['urlList'])
            ->filter(fn (string $url) => str_starts_with($url, $prefixe))
            ->map(fn (string $url) => rawurldecode(substr($url, strlen($prefixe))))->values()->all();
    }

    /** @return array<string, array{array<string, mixed>}> */
    public static function biensHorsLigne(): array
    {
        return [
            'brouillon' => [['status' => PropertyStatus::Draft, 'published_at' => null]],
            'privé' => [['visibility' => 'private']],
            'de test' => [['is_test' => true]],
        ];
    }

    /** @param array<string, mixed> $etat */
    #[DataProvider('biensHorsLigne')]
    public function test_un_bien_hors_ligne_est_revalide_sans_etre_notifie(array $etat): void
    {
        $bien = Property::factory()->published()->create($etat);
        $adresse = Address::factory()->create(['addressable_type' => Property::class, 'addressable_id' => $bien->id]);
        $this->produire();

        $bien->update(['price' => 123_456]);
        $adresse->update(['neighborhood' => 'Mermoz']);
        $this->collaborateur($bien, $this->client());
        $bien->delete();

        $this->assertSame(array_fill(0, 4, $bien->slug), $this->slugsRevalides());
        $this->assertSame([], $this->slugsNotifies());
    }

    /** Ce qui change autour d'un bien en ligne reste notifié. */
    public function test_l_adresse_et_le_contact_d_un_bien_en_ligne_sont_notifies(): void
    {
        $bien = Property::factory()->published()->create();
        $adresse = Address::factory()->create(['addressable_type' => Property::class, 'addressable_id' => $bien->id]);
        $this->produire();

        $adresse->update(['neighborhood' => 'Mermoz']);
        $this->collaborateur($bien, $this->client());

        $this->assertSame([$bien->slug, $bien->slug], $this->slugsNotifies());
    }

    /** Sortir du public se notifie une fois ; les modifications suivantes, plus. */
    public function test_depublier_un_bien_en_ligne_notifie_une_fois(): void
    {
        $bien = Property::factory()->published()->create();
        $this->produire();

        $bien->update(['status' => PropertyStatus::Draft]);
        $this->assertSame([$bien->slug], $this->slugsNotifies());

        $bien->update(['price' => 123_456]);
        $this->assertSame([$bien->slug], $this->slugsNotifies());
        $this->assertSame([$bien->slug, $bien->slug], $this->slugsRevalides());
    }

    public function test_supprimer_un_bien_en_ligne_notifie_une_fois(): void
    {
        $bien = Property::factory()->published()->create();
        $this->produire();

        $bien->delete();

        $this->assertSame([$bien->slug], $this->slugsNotifies());
    }

    /** Un slug que le public n'a jamais vu ne part pas, même quand le bien passe en ligne. */
    public function test_renommer_en_publiant_ne_notifie_que_le_slug_public(): void
    {
        $bien = Property::factory()->published()->create(['status' => PropertyStatus::Draft, 'slug' => 'titre-de-travail-aaaaaa']);
        $this->produire();

        $bien->update(['status' => PropertyStatus::Available, 'slug' => 'villa-ngor-bbbbbb']);
        $this->assertSame(['villa-ngor-bbbbbb'], $this->slugsNotifies());

        $bien->update(['status' => PropertyStatus::Draft, 'slug' => 'nom-interne-cccccc']);
        $this->assertSame(['villa-ngor-bbbbbb', 'villa-ngor-bbbbbb'], $this->slugsNotifies());
    }

    /**
     * La réécriture modérée retire le bien du public DANS `updating` : l'état d'avant se lit après
     * `PropertyObserver`, sinon la sortie passe inaperçue.
     */
    public function test_une_reecriture_qui_part_en_moderation_notifie_la_sortie(): void
    {
        $agence = $this->agence();
        $bien = $this->bienDe($agence);
        $agence->update(['moderation_required' => true]);
        $this->actingAs($this->personnel($agence));
        $this->produire();

        $bien->update(['title' => 'Un tout autre titre']);

        $this->assertSame(PropertyStatus::PendingReview, $bien->fresh()->status);
        $this->assertSame([$bien->slug], $this->slugsNotifies());
    }

    /** Suspendre puis réactiver : le bien en ligne est notifié à chaque passage, le bien privé jamais. */
    public function test_la_suspension_d_une_agence_ne_notifie_que_ses_biens_en_ligne(): void
    {
        $agence = $this->agence();
        $enLigne = $this->bienDe($agence);
        $prive = $this->bienDe($agence, public: false);
        $this->produire();

        $agence->update(['status' => AgencyStatus::Suspended]);
        $this->assertSame([$enLigne->slug], $this->slugsNotifies());

        // Déjà hors du public : la supprimer, puis la restaurer suspendue, n'apprend rien aux moteurs.
        $agence->delete();
        $agence->restore();
        $this->assertSame([$enLigne->slug], $this->slugsNotifies());
        $this->assertContains($prive->slug, $this->slugsRevalides());

        $agence->update(['status' => AgencyStatus::Active]);
        $this->assertSame([$enLigne->slug, $enLigne->slug], $this->slugsNotifies());
    }

    public function test_supprimer_une_agence_active_notifie_ses_biens_en_ligne(): void
    {
        $agence = $this->agence();
        $enLigne = $this->bienDe($agence);
        $this->bienDe($agence, public: false);
        $this->produire();

        $agence->delete();

        $this->assertSame([$enLigne->slug], $this->slugsNotifies());
    }

    /** Le marquage de masse sort des biens du public : seuls ceux qui y étaient sont notifiés. */
    public function test_le_marquage_de_test_ne_notifie_que_les_biens_qui_etaient_en_ligne(): void
    {
        $enLigne = Property::factory()->published()->create(['title' => 'Property Test Filter - A']);
        $brouillon = Property::factory()->draft()->create(['title' => 'Property Test Filter - B']);
        $this->produire();

        $this->artisan('properties:flag-test')->assertSuccessful();

        $this->assertEqualsCanonicalizing([$enLigne->slug, $brouillon->slug], $this->slugsRevalides());
        $this->assertSame([$enLigne->slug], $this->slugsNotifies());
    }
}
