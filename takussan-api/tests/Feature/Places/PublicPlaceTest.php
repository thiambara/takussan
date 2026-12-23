<?php

namespace Tests\Feature\Places;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyType;
use App\Models\Enums\RentPeriod;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\PlaceText;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * TCK-3026 (ADR-0141 § 1, § 2, § 5) — `GET /api/public/places/{city}[/{neighborhood}]` et
 * `GET /api/public/places` : slugs publics, compteurs par contrat × type regroupé, seuils
 * d'indexation, texte publié dans la langue demandée (jamais un brouillon), agences du lieu.
 */
class PublicPlaceTest extends TestCase
{
    use RefreshDatabase;

    private GeoCity $dakar;

    protected function setUp(): void
    {
        parent::setUp();
        $region = GeoRegion::factory()->create(['slug' => 'dakar', 'name' => 'Dakar', 'code' => 'SN-DK']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
    }

    private function quartier(string $slug, array $attributs = []): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => $slug, 'name' => ucfirst($slug)] + $attributs);
    }

    /** Un bien EN LIGNE, au quartier donné, de type, contrat et période FIXÉS. */
    private function bien(GeoNeighborhood $q, PropertyType $type, ContractType $contrat, ?RentPeriod $periode = null, array $attributs = []): Property
    {
        $bien = Property::factory()->published()->create([
            'type' => $type,
            'contract_type' => $contrat,
            'rent_period' => $periode,
        ] + $attributs);
        $adresse = Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $bien->id,
            'geo_city_id' => $this->dakar->id,
            'geo_neighborhood_id' => $q->id,
            'city' => 'Dakar',
            'neighborhood' => $q->name,
        ]);
        $this->assertSame([$this->dakar->id, $q->id], [(int) $adresse->refresh()->geo_city_id, (int) $adresse->geo_neighborhood_id]);

        return $bien;
    }

    private function biens(int $n, GeoNeighborhood $q, PropertyType $type = PropertyType::Apartment, ContractType $contrat = ContractType::Rent, ?RentPeriod $periode = RentPeriod::Monthly): void
    {
        for ($i = 0; $i < $n; $i++) {
            $this->bien($q, $type, $contrat, $periode);
        }
    }

    private function texte(GeoCity|GeoNeighborhood $lieu, string $locale = 'fr', bool $publie = true): PlaceText
    {
        $f = PlaceText::factory()->forPlace($lieu);

        return ($publie ? $f->published() : $f)->create(['locale' => $locale, 'intro' => "Intro {$locale}"]);
    }

    /** AC1 — compteurs exacts d'un jeu connu, par contrat et type regroupé. */
    public function test_ac1_les_compteurs_de_mermoz_par_contrat_et_type_regroupe(): void
    {
        $mermoz = $this->quartier('mermoz');
        $ouakam = $this->quartier('ouakam');

        $this->bien($mermoz, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly);
        $this->bien($mermoz, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly);
        $this->bien($mermoz, PropertyType::Studio, ContractType::Rent, RentPeriod::Yearly);
        $sansPeriode = $this->bien($mermoz, PropertyType::House, ContractType::Rent, RentPeriod::Monthly);
        // « période absente » : le crochet du modèle la remplace par `monthly`, d'où l'écriture brute.
        DB::table('properties')->where('id', $sansPeriode->id)->update(['rent_period' => null]);
        $this->bien($mermoz, PropertyType::Villa, ContractType::Rent, RentPeriod::Daily);
        $this->bien($mermoz, PropertyType::Room, ContractType::Rent, RentPeriod::Weekly);
        $this->bien($mermoz, PropertyType::Land, ContractType::Sale);
        $this->bien($mermoz, PropertyType::Office, ContractType::Sale);
        $this->bien($mermoz, PropertyType::Warehouse, ContractType::Sale);
        // Hors ligne : ni compté au quartier, ni à la ville.
        $this->bien($mermoz, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['published_at' => null]);
        $this->bien($mermoz, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['status' => PropertyStatus::Rented]);
        // Un autre quartier de la ville.
        $this->bien($ouakam, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly);

        $data = $this->getJson('/api/public/places/dakar/mermoz')->assertOk()->json('data');

        $this->assertSame(9, $data['counts']['total']);
        $this->assertSame(
            ['total' => 4, 'types' => ['apartment' => 3, 'room' => 0, 'house' => 1, 'land' => 0, 'commercial' => 0]],
            $data['counts']['contracts']['rent'],
        );
        // short-stay : journalière et hebdomadaire SEULEMENT (la mensuelle et l'annuelle sont en `rent`).
        $this->assertSame(
            ['total' => 2, 'types' => ['apartment' => 0, 'room' => 1, 'house' => 1, 'land' => 0, 'commercial' => 0]],
            $data['counts']['contracts']['short-stay'],
        );
        // L'entrepôt compte au total du contrat, jamais dans une facette de type.
        $this->assertSame(
            ['total' => 3, 'types' => ['apartment' => 0, 'room' => 0, 'house' => 0, 'land' => 1, 'commercial' => 1]],
            $data['counts']['contracts']['sale'],
        );
        $this->assertSame('mermoz', $data['slug']);
        $this->assertSame(['name' => 'Dakar', 'slug' => 'dakar'], $data['city']);
        $this->assertSame(['name' => 'Dakar', 'slug' => 'dakar'], $data['region']);

        $ville = $this->getJson('/api/public/places/dakar')->assertOk()->json('data');
        $this->assertSame(10, $ville['counts']['total']);
        $this->assertSame(['mermoz', 'ouakam'], array_column($ville['neighborhoods'], 'slug'));
        $this->assertSame([9, 1], array_column(array_column($ville['neighborhoods'], 'counts'), 'total'));
    }

    /** Un homonyme du pays est suffixé du slug de sa région ; un slug unique ne l'est pas. */
    public function test_une_ville_homonyme_est_suffixee_de_sa_region(): void
    {
        foreach (['kolda', 'kaffrine'] as $r) {
            GeoCity::factory()->for(GeoRegion::factory()->create(['slug' => $r]), 'region')->create(['slug' => 'velingara', 'name' => 'Vélingara']);
        }

        $this->getJson('/api/public/places/velingara-kolda')->assertOk()->assertJsonPath('data.slug', 'velingara-kolda')->assertJsonPath('data.region.slug', 'kolda');
        $this->getJson('/api/public/places/velingara-kaffrine')->assertOk()->assertJsonPath('data.region.slug', 'kaffrine');
        $this->getJson('/api/public/places/velingara')->assertNotFound();
        $this->getJson('/api/public/places/dakar')->assertOk()->assertJsonPath('data.slug', 'dakar');
        $this->getJson('/api/public/places/inconnue')->assertNotFound();
    }

    /** Un quartier dont le slug est un segment de contrat est servi sous `{slug}-quartier`. */
    public function test_un_quartier_nomme_rent_est_suffixe(): void
    {
        $q = $this->quartier('rent');

        $this->getJson('/api/public/places/dakar/rent-quartier')->assertOk()->assertJsonPath('data.id', $q->id)->assertJsonPath('data.slug', 'rent-quartier');
        $this->getJson('/api/public/places/dakar/rent')->assertNotFound();
        $this->getJson('/api/public/places/dakar')->assertOk()->assertJsonPath('data.neighborhoods.0.slug', 'rent-quartier');
    }

    /** Fusionné → le corps de la cible et `canonical` ; refusé, en attente, fusionné vers une attente → 404. */
    public function test_fusionne_canonical_refuse_et_en_attente_404(): void
    {
        $cible = $this->quartier('mermoz');
        $this->quartier('mermos', ['merged_into_id' => $cible->id]);
        $auteur = User::factory()->create();
        $attente = GeoNeighborhood::factory()->for($this->dakar, 'city')->pending($auteur)->create(['slug' => 'proposition', 'name' => 'Proposition']);
        $this->quartier('vers-attente', ['merged_into_id' => $attente->id]);
        $this->quartier('refuse', ['status' => 'rejected']);

        $this->getJson('/api/public/places/dakar/mermos')->assertOk()
            ->assertJsonPath('data.id', $cible->id)
            ->assertJsonPath('data.canonical', ['city' => 'dakar', 'neighborhood' => 'mermoz']);
        $this->getJson('/api/public/places/dakar/mermoz')->assertOk()->assertJsonPath('data.canonical', null);
        $this->getJson('/api/public/places/dakar/refuse')->assertNotFound();
        $this->getJson('/api/public/places/dakar/proposition')->assertNotFound();
        $this->getJson('/api/public/places/dakar/vers-attente')->assertNotFound();

        $slugs = array_column($this->getJson('/api/public/places/dakar')->json('data.neighborhoods'), 'slug');
        $this->assertSame(['mermoz'], $slugs);
    }

    /** AC2 — sans annonce et avec un texte publié : indexable ; sans texte et 2 annonces : non ; 3 : oui. */
    public function test_ac2_le_seuil_du_lieu(): void
    {
        $avecTexte = $this->quartier('avec-texte');
        $this->texte($avecTexte);
        $deux = $this->quartier('deux');
        $this->biens(2, $deux);
        $trois = $this->quartier('trois');
        $this->biens(3, $trois);

        $this->getJson('/api/public/places/dakar/avec-texte')->assertOk()->assertJsonPath('data.indexable', true)->assertJsonPath('data.counts.total', 0);
        $this->getJson('/api/public/places/dakar/deux')->assertOk()->assertJsonPath('data.indexable', false);
        $this->getJson('/api/public/places/dakar/trois')->assertOk()->assertJsonPath('data.indexable', true);
    }

    /** Une facette lieu × contrat (× type) s'indexe à partir de 5 annonces, pas à 4. */
    public function test_le_seuil_des_facettes(): void
    {
        $cinq = $this->quartier('cinq');
        $this->biens(5, $cinq);
        $this->biens(4, $cinq, PropertyType::Land, ContractType::Sale, null);
        $quatre = $this->quartier('quatre');
        $this->biens(4, $quatre);

        $this->getJson('/api/public/places/dakar/cinq')->assertOk()->assertJsonPath('data.indexable_facets', [
            ['contract' => 'rent', 'type' => null, 'count' => 5],
            ['contract' => 'rent', 'type' => 'apartment', 'count' => 5],
        ]);
        $this->getJson('/api/public/places/dakar/quatre')->assertOk()->assertJsonPath('data.indexable_facets', []);
    }

    /** Un brouillon n'est jamais servi : ni rendu, ni compté pour `indexable`, ni listé au sitemap. */
    public function test_un_brouillon_n_est_jamais_servi(): void
    {
        $q = $this->quartier('brouillon');
        $this->texte($q, 'fr', publie: false);
        $this->texte($this->dakar, 'fr', publie: false);

        $page = $this->getJson('/api/public/places/dakar/brouillon')->assertOk();
        $page->assertJsonPath('data.text', null)->assertJsonPath('data.indexable', false);
        $this->getJson('/api/public/places/dakar')->assertOk()
            ->assertJsonPath('data.text', null)
            ->assertJsonPath('data.neighborhoods.0.indexable', false);
        $this->assertSame([], $this->getJson('/api/public/places')->assertOk()->json('data'));
    }

    /** `wo` reçoit le texte `fr` ; `en` le sien s'il existe, sinon le `fr`. Jamais d'identifiant du relecteur. */
    public function test_la_langue_du_texte_et_le_repli_fr(): void
    {
        $relecteur = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $q = $this->quartier('mermoz');
        PlaceText::factory()->forPlace($q)->published($relecteur)->create(['locale' => 'fr', 'intro' => 'Intro fr']);
        $seulFr = $this->quartier('ouakam');
        $this->texte($seulFr, 'fr');
        $this->texte($q, 'en');

        $wo = $this->getJson('/api/public/places/dakar/mermoz', ['Accept-Language' => 'wo'])->assertOk();
        $wo->assertJsonPath('data.text.locale', 'fr')->assertJsonPath('data.text.intro', 'Intro fr')->assertJsonPath('data.text.reviewed_by', 'Awa Ndiaye');
        $this->assertArrayNotHasKey('reviewed_by_id', $wo->json('data.text'));
        $this->getJson('/api/public/places/dakar/mermoz', ['Accept-Language' => 'en'])->assertJsonPath('data.text.locale', 'en');
        $this->getJson('/api/public/places/dakar/mermoz', ['Accept-Language' => 'fr'])->assertJsonPath('data.text.locale', 'fr');
        $this->getJson('/api/public/places/dakar/ouakam', ['Accept-Language' => 'en'])->assertJsonPath('data.text.locale', 'fr');
    }

    /**
     * TCK-3124 (P256.01) — une seule règle, par langue : ce que le sitemap (`indexable_locales`) et la tuile de la
     * ville annoncent est ce que la page dit d'elle-même. Un texte anglais seul ne sert que `/en`.
     */
    public function test_le_sitemap_et_la_tuile_suivent_la_langue_de_la_page(): void
    {
        $this->texte($this->quartier('anglais'), 'en');
        $this->texte($this->quartier('francais'), 'fr');
        $fourni = $this->quartier('fourni');
        $this->biens(3, $fourni);
        $this->texte($fourni, 'en');

        $sitemap = collect($this->getJson('/api/public/places')->assertOk()->json('data'))->keyBy('neighborhood');
        $this->assertSame(['en'], $sitemap['anglais']['indexable_locales']);
        $this->assertSame(['fr', 'en', 'wo'], $sitemap['francais']['indexable_locales']);
        $this->assertSame(['fr', 'en', 'wo'], $sitemap['fourni']['indexable_locales']);

        foreach (['fr', 'en', 'wo'] as $langue) {
            $tuiles = collect($this->getJson('/api/public/places/dakar', ['Accept-Language' => $langue])->assertOk()->json('data.neighborhoods'))->keyBy('slug');
            foreach (['anglais', 'francais', 'fourni'] as $slug) {
                $page = $this->getJson("/api/public/places/dakar/{$slug}", ['Accept-Language' => $langue])->assertOk()->json('data.indexable');
                $this->assertSame($page, in_array($langue, $sitemap[$slug]['indexable_locales'], true), "sitemap {$slug} {$langue}");
                $this->assertSame($page, $tuiles[$slug]['indexable'], "tuile {$slug} {$langue}");
            }
        }
    }

    /** TCK-3132 (P256.06) — la rédaction signe dans l'une ou l'autre langue ; tout autre nom est une personne. */
    public function test_le_texte_dit_si_la_redaction_le_signe(): void
    {
        foreach (['Rédaction Takussan' => true, 'Takussan editorial team' => true, 'Awa Ndiaye' => false] as $signature => $attendu) {
            $q = $this->quartier(Str::slug($signature));
            PlaceText::factory()->forPlace($q)->published()->create(['locale' => 'fr', 'author_name' => $signature]);

            $this->getJson("/api/public/places/dakar/{$q->slug}")->assertOk()
                ->assertJsonPath('data.text.author_name', $signature)
                ->assertJsonPath('data.text.signed_by_editorial_team', $attendu);
        }
    }

    /** AC4 — le sitemap ne liste aucune facette sous 5 annonces, ni un lieu sous les deux seuils. */
    public function test_ac4_le_sitemap_ne_liste_aucune_facette_sous_cinq(): void
    {
        $riche = $this->quartier('riche');
        $this->biens(5, $riche);
        $this->biens(4, $riche, PropertyType::House, ContractType::Rent, RentPeriod::Daily);
        $mince = $this->quartier('mince');
        $this->biens(2, $mince);
        $redige = $this->quartier('redige');
        $texte = $this->texte($redige);

        $data = collect($this->getJson('/api/public/places')->assertOk()->json('data'));

        $this->assertSame(['dakar', 'riche', 'redige'], $data->map(fn ($e) => $e['neighborhood'] ?? $e['city'])->all());
        foreach ($data as $entree) {
            foreach ($entree['indexable_facets'] as $f) {
                $this->assertGreaterThanOrEqual(5, $f['count']);
            }
        }
        $this->assertSame(
            [['contract' => 'rent', 'type' => null, 'count' => 5], ['contract' => 'rent', 'type' => 'apartment', 'count' => 5]],
            $data->firstWhere('neighborhood', 'riche')['indexable_facets'],
        );
        // La ville : 5 + 4 + 2 = 11 annonces, `rent` 7, `short-stay` 4 → `rent` et `rent/apartment` seulement.
        $this->assertSame(
            [['contract' => 'rent', 'type' => null, 'count' => 7], ['contract' => 'rent', 'type' => 'apartment', 'count' => 7]],
            $data->firstWhere('type', 'city')['indexable_facets'],
        );
        $this->assertSame(['fr'], $data->firstWhere('neighborhood', 'redige')['text_locales']);
        $this->assertSame($texte->updated_at->utc()->format(DATE_ATOM), $data->firstWhere('neighborhood', 'redige')['lastmod']);
    }

    /**
     * Les agences du lieu : celles de l'annuaire public qui y publient, triées par annonces dans le lieu, sans
     * contact, VÉRIFIÉES seulement (TCK-3026) : une agence de l'annuaire non vérifiée qui publie dans le lieu n'y
     * figure pas. `is_verified` est rendu pour l'écusson.
     */
    public function test_les_agences_du_lieu(): void
    {
        $q = $this->quartier('mermoz');
        $verifiee = Agency::factory()->create(['is_verified' => true, 'name' => 'Vérifiée']);
        $nonVerifiee = Agency::factory()->create(['is_verified' => false]);
        foreach ([$verifiee, $verifiee, $nonVerifiee] as $a) {
            $this->bien($q, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['agency_id' => $a->id]);
        }

        $agences = $this->getJson('/api/public/places/dakar/mermoz')->assertOk()->json('data.agencies');

        $this->assertSame([$verifiee->id], array_column($agences, 'id'));
        $this->assertSame(['id', 'slug', 'name', 'logo_url', 'is_verified', 'listings_count'], array_keys($agences[0]));
        $this->assertSame([true], array_column($agences, 'is_verified'));
        $this->assertSame([2], array_column($agences, 'listings_count'));
    }

    /**
     * Non-fuite (TCK-3028, suite) : seules les agences que l'annuaire public montre, et seulement pour leurs
     * annonces EN LIGNE du lieu. Écartées : une agence suspendue, une agence individuelle (`kind`), une agence
     * ouverte en libre-service et pas encore vérifiée, une agence dont les seuls biens du lieu sont hors ligne
     * (brouillon, privé, de test), une agence qui publie ailleurs. Le compte ne compte que les annonces en ligne
     * du lieu. Aucun champ de plus que la liste blanche, à aucun niveau.
     */
    public function test_les_agences_du_lieu_ne_laissent_rien_fuir(): void
    {
        $q = $this->quartier('mermoz');
        $ailleurs = $this->quartier('ouakam');
        $ok = Agency::factory()->create(['is_verified' => true, 'email' => 'secret@agence.test', 'phone' => '+221770000000']);
        // Vérifiées (la fabrique tire `is_verified` au hasard) : chacune est écartée par SA cause, pas par le hasard.
        $suspendue = Agency::factory()->create(['is_verified' => true]);
        $individuelle = Agency::factory()->individual()->create(['is_verified' => true]);
        $libreService = Agency::factory()->create(['is_verified' => false, 'verified_at' => null]);
        $horsLigne = Agency::factory()->create(['is_verified' => true]);
        $autreLieu = Agency::factory()->create(['is_verified' => true]);

        foreach ([$ok, $ok, $suspendue, $individuelle, $libreService] as $a) {
            $this->bien($q, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['agency_id' => $a->id]);
        }
        // Les biens hors ligne de l'agence retenue ne comptent pas ; ceux de `horsLigne` ne la font pas entrer.
        foreach ([$ok, $horsLigne] as $a) {
            $this->bien($q, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['agency_id' => $a->id, 'visibility' => 'private']);
            $this->bien($q, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['agency_id' => $a->id, 'is_test' => true]);
            $this->bien($q, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['agency_id' => $a->id, 'status' => PropertyStatus::Draft]);
        }
        $this->bien($ailleurs, PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['agency_id' => $autreLieu->id]);
        // Suspendue, puis ouverte en libre-service sans vérification, APRÈS la publication de leurs biens (une
        // agence libre-service non vérifiée ne peut pas publier) : c'est l'état de l'agence qui l'écarte.
        $suspendue->forceFill(['status' => AgencyStatus::Suspended])->save();
        $libreService->forceFill(['self_opened_at' => now()])->save();

        $reponse = $this->getJson('/api/public/places/dakar/mermoz')->assertOk();
        $agences = $reponse->json('data.agencies');

        $this->assertSame([$ok->id], array_column($agences, 'id'));
        $this->assertSame(['id', 'slug', 'name', 'logo_url', 'is_verified', 'listings_count'], array_keys($agences[0]));
        $this->assertSame(2, $agences[0]['listings_count']);
        $this->assertStringNotContainsString('secret@agence.test', $reponse->getContent());
        $this->assertStringNotContainsString('770000000', $reponse->getContent());
    }

    /**
     * TCK-3028 (suite) — la fiche publique rend les slugs PUBLICS de la page de lieu du bien (`location.place`), par les
     * identifiants du référentiel : homonyme suffixé de sa région, cible d'un quartier fusionné, `null` pour un quartier
     * en attente ou une adresse non rattachée. Seulement sur la fiche, jamais en liste.
     */
    public function test_la_fiche_rend_les_slugs_publics_de_son_lieu(): void
    {
        $kolda = GeoCity::factory()->for(GeoRegion::factory()->create(['slug' => 'kolda']), 'region')->create(['slug' => 'velingara', 'name' => 'Vélingara']);
        GeoCity::factory()->for(GeoRegion::factory()->create(['slug' => 'kaffrine']), 'region')->create(['slug' => 'velingara', 'name' => 'Vélingara']);
        $centre = GeoNeighborhood::factory()->for($kolda, 'city')->create(['slug' => 'centre', 'name' => 'Centre']);
        $mermoz = $this->quartier('mermoz');
        $mermos = $this->quartier('mermos', ['merged_into_id' => $mermoz->id]);
        $attente = GeoNeighborhood::factory()->for($this->dakar, 'city')->pending(User::factory()->create())->create(['slug' => 'proposition', 'name' => 'Proposition']);

        $place = function (?int $ville, ?int $quartier): mixed {
            $bien = $this->bien($this->quartier('q'.uniqid()), PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly);
            // Écriture brute : le canonisateur d'adresse rattacherait à la cible et ne laisserait pas l'état voulu.
            DB::table('addresses')->where('addressable_id', $bien->id)->where('addressable_type', Property::class)
                ->update(['geo_city_id' => $ville, 'geo_neighborhood_id' => $quartier]);

            return $this->getJson('/api/public/properties/'.$bien->slug)->assertOk()->json('data.location.place');
        };

        $this->assertSame(['city' => 'velingara-kolda', 'neighborhood' => 'centre'], $place($kolda->id, $centre->id));
        $this->assertSame(['city' => 'dakar', 'neighborhood' => 'mermoz'], $place($this->dakar->id, $mermoz->id));
        $this->assertSame(['city' => 'dakar', 'neighborhood' => 'mermoz'], $place($this->dakar->id, $mermos->id));
        $this->assertSame(['city' => 'dakar', 'neighborhood' => null], $place($this->dakar->id, $attente->id));
        $this->assertSame(['city' => 'dakar', 'neighborhood' => null], $place($this->dakar->id, null));
        $this->assertNull($place(null, null));

        $liste = $this->getJson('/api/public/properties')->assertOk()->json('data.0.location');
        $this->assertArrayNotHasKey('place', $liste);
    }
}
