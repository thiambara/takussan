<?php

namespace Tests\Feature\Places;

use App\Models\Address;
use App\Models\Enums\ContractType;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyType;
use App\Models\Enums\RentPeriod;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\Property;
use App\Services\Places\CompteursDuLieu;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\InteractsWithMeilisearch;
use Tests\TestCase;

/**
 * TCK-3028 (suite, ADR-0141 § 2) — la LISTE d'une page de lieu contient exactement les biens que son COMPTEUR compte.
 *
 * La page `/places/{ville}[/{quartier}][/{contrat}[/{type}]]` affiche le compteur de `GET /api/public/places/…`
 * (`CompteursDuLieu`, SQL) et liste `GET /api/public/properties/search?place_city=…&place_neighborhood=…
 * &place_contract=…&type=…` (Meilisearch). Le jeu ci-dessous est fait pour départager : période absente, chaque
 * période, vente, type hors des groupes, bien hors ligne, adresse NON rattachée au référentiel portant les mêmes
 * noms, ville homonyme d'une autre région.
 */
class ListeEtCompteurDuLieuTest extends TestCase
{
    use InteractsWithMeilisearch;
    use RefreshDatabase;

    private GeoCity $dakar;

    /** @var array<string, list<int>> les biens attendus, par lieu ('dakar', 'dakar/mermoz') et facette */
    private array $attendus = [];

    protected function setUp(): void
    {
        parent::setUp();
        $region = GeoRegion::factory()->create(['slug' => 'dakar', 'name' => 'Dakar', 'code' => 'SN-DK']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
    }

    /** Un bien EN LIGNE, à l'adresse donnée (identifiants du référentiel ou non). */
    private function bien(PropertyType $type, ContractType $contrat, ?RentPeriod $periode, array $adresse, array $attributs = []): Property
    {
        $bien = Property::factory()->published()->create([
            'type' => $type,
            'contract_type' => $contrat,
            'rent_period' => $periode,
        ] + $attributs);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $bien->id,
        ] + $adresse);

        return $bien;
    }

    /** Le jeu fixé ; renvoie [mermoz, ouakam]. */
    private function jeu(): array
    {
        $mermoz = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'mermoz', 'name' => 'Mermoz']);
        $ouakam = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'ouakam', 'name' => 'Ouakam']);
        $a = fn (GeoNeighborhood $q) => ['geo_city_id' => $this->dakar->id, 'geo_neighborhood_id' => $q->id, 'city' => 'Dakar', 'neighborhood' => $q->name];

        $m = [];
        $m['mensuel'] = $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, $a($mermoz));
        $m['annuel'] = $this->bien(PropertyType::Studio, ContractType::Rent, RentPeriod::Yearly, $a($mermoz));
        $m['sans_periode'] = $this->bien(PropertyType::House, ContractType::Rent, RentPeriod::Monthly, $a($mermoz));
        // « période absente » : le crochet du modèle la remplace par `monthly`, d'où l'écriture brute.
        DB::table('properties')->where('id', $m['sans_periode']->id)->update(['rent_period' => null]);
        $m['journalier'] = $this->bien(PropertyType::Villa, ContractType::Rent, RentPeriod::Daily, $a($mermoz));
        $m['hebdo'] = $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Weekly, $a($mermoz));
        $m['terrain'] = $this->bien(PropertyType::Land, ContractType::Sale, null, $a($mermoz));
        $m['entrepot'] = $this->bien(PropertyType::Warehouse, ContractType::Sale, null, $a($mermoz));
        $o = $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, $a($ouakam));

        // Ni comptés ni listés : hors ligne ; adresses NON rattachées aux mêmes noms ; homonyme d'une autre région.
        $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, $a($mermoz), ['status' => PropertyStatus::Rented]);
        // (`GeoAddressCanonicalizer` rattache une adresse écrite par le modèle : une adresse ancienne ne l'est pas.)
        $libres = [
            $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['city' => 'Dakar', 'neighborhood' => 'Mermoz']),
            $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Daily, ['city' => 'Dakar', 'neighborhood' => 'Mermoz']),
        ];
        DB::table('addresses')->where('addressable_type', Property::class)->whereIn('addressable_id', collect($libres)->map->id)
            ->update(['geo_city_id' => null, 'geo_neighborhood_id' => null]);
        $autreRegion = GeoRegion::factory()->create(['slug' => 'thies', 'name' => 'Thiès', 'code' => 'SN-TH']);
        $homonyme = GeoCity::factory()->for($autreRegion, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $chezLHomonyme = $this->bien(PropertyType::Apartment, ContractType::Rent, RentPeriod::Monthly, ['geo_city_id' => $homonyme->id, 'city' => 'Dakar', 'region' => 'Thiès']);
        $this->assertSame($homonyme->id, (int) $chezLHomonyme->address()->first()->geo_city_id, 'le canonisateur a gardé l’homonyme');

        $ids = fn (array $biens) => collect($biens)->map->id->sort()->values()->all();
        $quartier = [
            '' => $ids($m),
            'rent' => $ids([$m['mensuel'], $m['annuel'], $m['sans_periode']]),
            'rent/apartment' => $ids([$m['mensuel'], $m['annuel']]),
            'rent/house' => $ids([$m['sans_periode']]),
            'short-stay' => $ids([$m['journalier'], $m['hebdo']]),
            'short-stay/apartment' => $ids([$m['hebdo']]),
            'short-stay/house' => $ids([$m['journalier']]),
            'sale' => $ids([$m['terrain'], $m['entrepot']]),
            'sale/land' => $ids([$m['terrain']]),
            'sale/commercial' => [],
        ];
        foreach ($quartier as $facette => $liste) {
            $this->attendus["mermoz:{$facette}"] = $liste;
        }
        $this->attendus['ville:'] = $ids([...array_values($m), $o]);
        $this->attendus['ville:rent'] = $ids([$m['mensuel'], $m['annuel'], $m['sans_periode'], $o]);
        $this->attendus['ville:rent/apartment'] = $ids([$m['mensuel'], $m['annuel'], $o]);
        $this->attendus['ville:short-stay'] = $quartier['short-stay'];
        $this->attendus['ville:sale'] = $quartier['sale'];

        return [$mermoz, $ouakam];
    }

    /** Les identifiants que la LISTE de la page rend, comme le front la demande (`rechercheDuLieu`). */
    private function liste(string $ville, ?string $quartier, ?string $contrat, ?string $type): array
    {
        $p = ['place_city' => $ville, 'placements' => 'false', 'per_page' => 100];
        if ($quartier !== null) {
            $p['place_neighborhood'] = $quartier;
        }
        if ($contrat !== null) {
            $p['place_contract'] = $contrat;
        }
        if ($type !== null) {
            $p['type'] = implode(',', array_map(fn (PropertyType $t) => $t->value, CompteursDuLieu::typesRegroupes()[$type]));
        }

        $ids = collect($this->getJson('/api/public/properties/search?'.http_build_query($p))->assertOk()->json('data'))
            ->pluck('id')->sort()->values()->all();

        return $ids;
    }

    /** Le compteur de la page, tel que `GET /api/public/places/…` le rend (le `compteDeLaPage` du front). */
    private static function compte(array $counts, ?string $contrat, ?string $type): int
    {
        if ($contrat === null) {
            return $counts['total'];
        }

        return $type === null ? $counts['contracts'][$contrat]['total'] : $counts['contracts'][$contrat]['types'][$type];
    }

    public function test_la_liste_de_chaque_facette_contient_exactement_les_biens_que_son_compteur_compte(): void
    {
        $this->jeu();
        $this->indexProperties();

        $villes = $this->getJson('/api/public/places/dakar-dakar')->assertOk()->json('data.counts');
        $mermoz = $this->getJson('/api/public/places/dakar-dakar/mermoz')->assertOk()->json('data.counts');

        foreach ($this->attendus as $cle => $attendu) {
            [$lieu, $facette] = explode(':', $cle);
            [$contrat, $type] = array_pad($facette === '' ? [] : explode('/', $facette), 2, null);
            $counts = $lieu === 'ville' ? $villes : $mermoz;

            $this->assertSame($attendu, $this->liste('dakar-dakar', $lieu === 'ville' ? null : 'mermoz', $contrat, $type), "liste {$cle}");
            $this->assertSame(count($attendu), self::compte($counts, $contrat, $type), "compteur {$cle}");
        }
    }

    public function test_un_slug_inconnu_rend_une_liste_vide_jamais_le_catalogue(): void
    {
        $this->jeu();
        $this->indexProperties();

        $this->assertSame([], $this->liste('inconnue', null, null, null));
        $this->assertSame([], $this->liste('dakar-dakar', 'inconnu', null, null));
    }

    public function test_les_parametres_de_lieu_sont_bornes_par_liste_blanche(): void
    {
        $this->getJson('/api/public/properties/search?place_city=dakar&place_contract=lease')
            ->assertUnprocessable()->assertJsonValidationErrors('place_contract');
        $this->getJson('/api/public/properties/search?place_city=Dakar%20Plateau')
            ->assertUnprocessable()->assertJsonValidationErrors('place_city');
        $this->getJson('/api/public/properties/search?place_neighborhood=mermoz')
            ->assertUnprocessable()->assertJsonValidationErrors('place_city');
    }
}
