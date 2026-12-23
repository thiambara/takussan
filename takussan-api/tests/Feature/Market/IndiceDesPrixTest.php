<?php

namespace Tests\Feature\Market;

use App\Models\Address;
use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyType;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\RentPeriod;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\MarketIndexSnapshot;
use App\Models\PlaceText;
use App\Models\Property;
use App\Models\User;
use App\Services\Market\IndiceDesPrix;
use App\Services\Property\PropertyPublication;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * TCK-3031 (ADR-0141 § 3) — le calcul de l'indice des prix demandés et son instantané mensuel :
 * fenêtre de 90 jours reconstituée de `published_at` / `left_public_at`, dernier prix de la fenêtre
 * (`PropertyPriceHistory`), loyer mensuel, prix au m², exclusion IQR, quantiles continus, seuil de
 * 10 annonces et de 3 annonceurs, ajout seul.
 *
 * Mois mesuré : octobre 2026 ; fenêtre `[2026-08-02, 2026-11-01[` (heure de Dakar = UTC).
 */
class IndiceDesPrixTest extends TestCase
{
    use RefreshDatabase;

    private GeoCity $dakar;

    private GeoNeighborhood $mermoz;

    private CarbonImmutable $octobre;

    protected function setUp(): void
    {
        parent::setUp();
        $region = GeoRegion::factory()->create(['slug' => 'dakar', 'name' => 'Dakar', 'code' => 'SN-DK']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->mermoz = $this->quartier('mermoz');
        $this->octobre = IndiceDesPrix::periode('2026-10');
        $this->travelTo(CarbonImmutable::parse('2026-10-10 12:00:00'));
    }

    private function quartier(string $slug): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => $slug, 'name' => ucfirst($slug)]);
    }

    /** Un bien EN LIGNE, publié maintenant, au quartier donné. */
    private function bien(float $prix, array $attributs = [], ?GeoNeighborhood $q = null): Property
    {
        $q ??= $this->mermoz;
        $bien = Property::factory()->published()->create($attributs + [
            'type' => PropertyType::Apartment,
            'contract_type' => ContractType::Rent,
            'rent_period' => RentPeriod::Monthly,
            'bedrooms' => 2,
            'area' => 100,
            'price' => $prix,
            'currency' => Currency::XOF,
            'is_test' => false,
        ]);
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $bien->id,
            'geo_city_id' => $this->dakar->id,
            'geo_neighborhood_id' => $q->id,
            'city' => 'Dakar',
            'neighborhood' => $q->name,
        ]);

        return $bien;
    }

    /** @param  list<float>  $prix */
    private function biens(array $prix, array $attributs = [], ?GeoNeighborhood $q = null): void
    {
        foreach ($prix as $p) {
            $this->bien($p, $attributs, $q);
        }
    }

    /** @return array<string, mixed>|null */
    private function caseDe(array $cases, string $placeType, int $placeId, string $contrat, string $groupe, ?int $chambres): ?array
    {
        foreach ($cases as $c) {
            if ($c['place_type'] === $placeType && $c['place_id'] === $placeId && $c['contract'] === $contrat
                && $c['type_group'] === $groupe && $c['bedrooms'] === $chambres) {
                return $c;
            }
        }

        return null;
    }

    private function indice(): IndiceDesPrix
    {
        return app(IndiceDesPrix::class);
    }

    /**
     * AC1 — 12 loyers d'appartements 2 chambres à Mermoz : 200 000 à 300 000 par pas de 10 000, plus
     * 2 000 000. Brut : Q1 = 227 500 (h = 2,75), Q3 = 282 500 (h = 8,25), IQR = 55 000, borne haute
     * 365 000 → 2 000 000 écarté. Retenues (11) : médiane 250 000, Q1 225 000 (h = 2,5), Q3 275 000.
     */
    public function test_ac1_mediane_et_quartiles_d_un_jeu_connu_une_valeur_aberrante_exclue(): void
    {
        $this->biens([...range(200_000, 300_000, 10_000), 2_000_000]);

        $cases = $this->indice()->cases($this->octobre);
        $attendu = ['median' => 250000.0, 'q1' => 225000.0, 'q3' => 275000.0, 'sample_size' => 11, 'is_published' => true];

        foreach ([
            [PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 2],
            [PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, null],
            [PlaceText::TYPE_CITY, $this->dakar->id, 2],
        ] as [$type, $id, $chambres]) {
            $case = $this->caseDe($cases, $type, $id, 'rent', 'apartment', $chambres);
            $this->assertNotNull($case, "case {$type}/{$id}/{$chambres}");
            $this->assertSame($attendu, array_intersect_key($case, $attendu));
            $this->assertSame(MarketIndexSnapshot::METRIC_MONTHLY_RENT, $case['metric']);
        }
        $this->assertNull($this->caseDe($cases, PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'apartment', 3));
    }

    public function test_les_quantiles_sont_continus(): void
    {
        $this->assertSame(['median' => 25.0, 'q1' => 17.5, 'q3' => 32.5, 'sample_size' => 4], IndiceDesPrix::statistiques([40, 10, 30, 20]));
        $this->assertSame(['median' => 7.0, 'q1' => 7.0, 'q3' => 7.0, 'sample_size' => 1], IndiceDesPrix::statistiques([7]));
    }

    public function test_un_loyer_annuel_compte_divise_par_douze(): void
    {
        $this->biens(array_fill(0, 10, 3_000_000), ['rent_period' => RentPeriod::Yearly]);

        $case = $this->caseDe($this->indice()->cases($this->octobre), PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'apartment', null);

        $this->assertSame(250000.0, $case['median']);
    }

    public function test_la_courte_duree_la_devise_etrangere_et_le_bien_de_test_sont_exclus(): void
    {
        $this->biens(array_fill(0, 10, 20_000), ['rent_period' => RentPeriod::Daily]);
        $this->biens(array_fill(0, 10, 15_000), ['rent_period' => RentPeriod::Weekly]);
        $this->biens(array_fill(0, 10, 250_000), ['currency' => Currency::XAF]);
        $this->biens(array_fill(0, 10, 250_000), ['is_test' => true]);

        $this->assertSame([], $this->indice()->cases($this->octobre));
    }

    /**
     * ADR-0077 : aucune table `radar_*` n'est lue ; un bien publié POUR un annonceur du Radar est en ligne sur
     * Takussan et compte — jusqu'à ce qu'on le retire (la révocation écrit `archivedAttributes()` ou efface
     * `published_at`) : il sort alors de l'indice, sans attendre la fin de la fenêtre.
     */
    public function test_un_bien_publie_pour_un_annonceur_du_radar_compte_et_sort_a_la_revocation(): void
    {
        $bien = $this->bien(250_000, ['metadata' => ['radar_listing_id' => 42]]);
        $this->assertSame([$bien->id], array_column($this->indice()->annonces($this->octobre), 'id'));

        $bien->forceFill(app(PropertyPublication::class)->archivedAttributes())->save();

        $this->assertSame([], $this->indice()->annonces($this->octobre));
    }

    public function test_le_seuil_de_dix_annonces_retenues_apres_exclusion(): void
    {
        // 10 brutes dont une aberrante → 9 retenues : écrite, non publiée.
        $this->biens([...range(200_000, 280_000, 10_000), 5_000_000]);
        $sous = $this->caseDe($this->indice()->cases($this->octobre), PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'apartment', 2);
        $this->assertSame([9, false], [$sous['sample_size'], $sous['is_published']]);

        $this->bien(290_000);
        $au = $this->caseDe($this->indice()->cases($this->octobre), PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'apartment', 2);
        $this->assertSame([10, true], [$au['sample_size'], $au['is_published']]);
    }

    private function deuxChambresAMermoz(): ?array
    {
        return $this->caseDe($this->indice()->cases($this->octobre), PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'apartment', 2);
    }

    /**
     * TCK-3218 (P266.02, méthode v2) — dix annonces ne suffisent plus : il en faut de trois annonceurs, l'agence, sinon
     * l'auteur. À un ou deux annonceurs, la médiane dirait le tarif de l'un à l'autre.
     */
    public function test_le_seuil_demande_aussi_trois_annonceurs_distincts(): void
    {
        $agence = Agency::factory()->create();
        // Dix annonces de dix auteurs, d'une SEULE agence : un seul annonceur.
        $this->biens(range(200_000, 290_000, 10_000), ['agency_id' => $agence->id]);
        $case = $this->deuxChambresAMermoz();
        $this->assertSame([10, false], [$case['sample_size'], $case['is_published']]);

        // Un particulier, deux annonces : deux annonceurs.
        $particulier = User::factory()->create();
        $this->biens([240_000, 250_000], ['agency_id' => null, 'user_id' => $particulier->id]);
        $case = $this->deuxChambresAMermoz();
        $this->assertSame([12, false], [$case['sample_size'], $case['is_published']]);

        // Un troisième annonceur dont l'annonce est écartée du calcul ne compte pas.
        $this->bien(9_000_000);
        $case = $this->deuxChambresAMermoz();
        $this->assertSame([12, false], [$case['sample_size'], $case['is_published']]);

        $this->bien(245_000);
        $case = $this->deuxChambresAMermoz();
        $this->assertSame([13, true], [$case['sample_size'], $case['is_published']]);
    }

    /** TCK-3218 (P266.02) — deux biens dont le doublon est CONFIRMÉ comptent une fois ; un soupçon ouvert ou écarté, non. */
    public function test_un_doublon_confirme_ne_compte_qu_une_fois(): void
    {
        $original = $this->bien(250_000);
        $copie = $this->bien(250_000);
        $copieDeLaCopie = $this->bien(250_000);
        $voisin = $this->bien(250_000);
        $soupcon = fn (Property $bien, Property $de, ?string $decision) => DuplicateSuspicion::query()->create([
            'property_id' => $bien->id, 'matched_property_id' => $de->id, 'signal' => DuplicateSuspicion::SIGNAL_PHOTO,
            'decision' => $decision, 'resolved_at' => $decision === null ? null : now(),
        ]);
        $soupcon($voisin, $original, 'reject');
        $soupcon($voisin, $copie, null);
        $this->assertCount(4, $this->indice()->annonces($this->octobre));

        $soupcon($copie, $original, 'hide');
        $soupcon($copieDeLaCopie, $copie, 'hide');

        $this->assertSame([$original->id, $voisin->id], array_column($this->indice()->annonces($this->octobre), 'id'));

        // L'original hors de la fenêtre, la copie en ligne reste comptée.
        $original->delete();
        $this->assertSame([$copie->id, $voisin->id], array_column($this->indice()->annonces($this->octobre), 'id'));
    }

    /**
     * TCK-3218 (P266.05, méthode v2) — le prix est celui de l'instant de référence, le contrat et la période ceux
     * d'aujourd'hui : un bien qui en a changé depuis cet instant est écarté, daté par le journal d'activité.
     */
    public function test_un_bien_dont_le_contrat_ou_la_periode_a_change_depuis_l_instant_de_reference_est_ecarte(): void
    {
        $vente = ['contract_type' => ContractType::Sale, 'rent_period' => null];
        $enLocation = ['contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly, 'price' => 250_000];

        $retireePuisLouee = $this->bien(45_000_000, $vente);
        $changeePuisRetiree = $this->bien(45_000_000, $vente);
        $nuitee = $this->bien(35_000, ['rent_period' => RentPeriod::Daily]);
        $jamaisRetiree = $this->bien(45_000_000, $vente);
        $prixSeul = $this->bien(260_000);

        $this->travelTo(CarbonImmutable::parse('2026-10-29 10:00:00'));
        $changeePuisRetiree->update($enLocation); // avant sa sortie : c'est bien une location qu'on a lue en ligne
        $this->travelTo(CarbonImmutable::parse('2026-10-30 10:00:00'));
        foreach ([$retireePuisLouee, $changeePuisRetiree, $nuitee] as $bien) {
            $bien->update(['status' => PropertyStatus::Unavailable]);
        }
        $this->travelTo(CarbonImmutable::parse('2026-10-31 10:00:00'));
        $retireePuisLouee->update($enLocation);
        $nuitee->update(['rent_period' => RentPeriod::Monthly]);
        $this->travelTo(CarbonImmutable::parse('2026-11-01 01:00:00'));
        $jamaisRetiree->update($enLocation); // toujours en ligne, mais après la fin du mois
        $prixSeul->update(['price' => 280_000]);

        $this->travelTo(CarbonImmutable::parse('2026-11-01 02:30:00'));
        $this->assertEquals(
            [$changeePuisRetiree->id => 250_000.0, $prixSeul->id => 260_000.0],
            collect($this->indice()->annonces($this->octobre))->pluck('valeur', 'id')->all(),
        );
    }

    /** TCK-3218 — un mois figé par la version 1 le reste : la version 2 n'y ajoute aucune ligne. */
    public function test_un_mois_fige_par_une_version_anterieure_n_est_pas_recalcule(): void
    {
        $this->biens(range(200_000, 290_000, 10_000));
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published()->create(['period' => '2026-10-01', 'method_version' => 1, 'median' => 199_999]);

        $this->travelTo(CarbonImmutable::parse('2026-11-01 02:30:00'));
        $this->artisan('market-index:snapshot')->assertSuccessful()->expectsOutputToContain('déjà figé');

        $this->assertSame([[1, '199999.00']], MarketIndexSnapshot::query()->get()->map(fn ($c) => [$c->method_version, $c->median])->all());
    }

    public function test_la_vente_au_m2_surface_renseignee_et_chambres_sans_objet(): void
    {
        $this->biens(array_fill(0, 10, 50_000_000), ['contract_type' => ContractType::Sale, 'rent_period' => null, 'area' => 200, 'bedrooms' => 3]);
        $this->bien(90_000_000, ['contract_type' => ContractType::Sale, 'rent_period' => null, 'area' => null]);

        $cases = $this->indice()->cases($this->octobre);
        $case = $this->caseDe($cases, PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'sale', 'apartment', null);

        $this->assertSame([250000.0, 10, MarketIndexSnapshot::METRIC_PRICE_PER_SQM], [$case['median'], $case['sample_size'], $case['metric']]);
        $this->assertNull($this->caseDe($cases, PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'sale', 'apartment', 3));
    }

    public function test_quatre_chambres_et_plus_et_pas_de_tranche_pour_la_chambre_ni_le_local(): void
    {
        $this->biens(array_fill(0, 10, 600_000), ['bedrooms' => 6, 'type' => PropertyType::Villa]);
        $this->biens(array_fill(0, 10, 80_000), ['type' => PropertyType::Room, 'bedrooms' => 1]);

        $cases = $this->indice()->cases($this->octobre);

        $this->assertSame(10, $this->caseDe($cases, PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'house', 4)['sample_size']);
        $this->assertNotNull($this->caseDe($cases, PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'room', null));
        $this->assertNull($this->caseDe($cases, PlaceText::TYPE_NEIGHBORHOOD, $this->mermoz->id, 'rent', 'room', 1));
    }

    /**
     * La fenêtre et le dernier prix : un bien loué dans la fenêtre compte à son prix de sortie ; un bien
     * sorti avant la fenêtre, publié après elle, ou jamais publié n'y compte pas ; un prix changé après
     * la fin compte à sa valeur d'avant.
     */
    public function test_en_ligne_a_un_moment_de_la_fenetre_a_son_dernier_prix(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-07-01 10:00:00'));
        $avant = $this->bien(999_000);
        $this->travelTo(CarbonImmutable::parse('2026-07-20 10:00:00'));
        $avant->update(['status' => PropertyStatus::Rented]); // sorti avant le 2026-08-02

        $this->travelTo(CarbonImmutable::parse('2026-09-01 10:00:00'));
        $loue = $this->bien(300_000);
        $relevePuisLoue = $this->bien(310_000);
        $this->travelTo(CarbonImmutable::parse('2026-09-15 10:00:00'));
        $loue->update(['status' => PropertyStatus::Rented]); // sorti dans la fenêtre : compte à 300 000
        $relevePuisLoue->update(['price' => 320_000]);
        $this->travelTo(CarbonImmutable::parse('2026-09-20 10:00:00'));
        $relevePuisLoue->update(['status' => PropertyStatus::Sold]);
        $this->travelTo(CarbonImmutable::parse('2026-10-25 10:00:00'));
        $relevePuisLoue->update(['price' => 777_000]); // après la sortie : sans effet

        $baisseApres = $this->bien(400_000);
        $this->travelTo(CarbonImmutable::parse('2026-11-05 10:00:00'));
        $baisseApres->update(['price' => 100_000]); // après la fin : compte à 400 000
        $this->bien(888_000); // publié après la fin
        Property::factory()->draft()->create(['price' => 555_000]); // jamais publié

        $valeurs = collect($this->indice()->annonces($this->octobre))->pluck('valeur', 'id')->all();
        ksort($valeurs);

        $this->assertEquals([$loue->id => 300_000.0, $relevePuisLoue->id => 320_000.0, $baisseApres->id => 400_000.0], $valeurs);
    }

    /** TCK-3228 (P266.08) — privé garde `published_at` : le bien était en ligne, il compte. Archiver ou dépublier l'efface. */
    public function test_un_bien_passe_en_prive_reste_compte_un_bien_archive_ou_depublie_non(): void
    {
        [$prive, $archive, $depublie] = [$this->bien(250_000), $this->bien(260_000), $this->bien(270_000)];
        $this->travelTo(CarbonImmutable::parse('2026-10-30 10:00:00'));
        $prive->update(['visibility' => PropertyVisibility::Private]);
        $archive->forceFill(app(PropertyPublication::class)->archivedAttributes())->save();
        $depublie->forceFill(app(PropertyPublication::class)->unpublishedAttributes())->save();

        $this->assertSame([$prive->id], array_column($this->indice()->annonces($this->octobre), 'id'));
    }

    /**
     * AC3 — relancer un mois figé ne modifie aucune ligne : ni un prix changé, ni une case neuve, ni une
     * case passée de 9 à 10 annonces. IndexNow n'est notifié qu'à la première écriture.
     */
    public function test_ac3_relancer_un_mois_fige_ne_modifie_aucune_ligne(): void
    {
        config(['services.indexnow.enabled' => true, 'services.indexnow.key' => 'cle-indexnow-1234', 'app.frontend_url' => 'https://www.takussan.com']);
        Http::fake(['api.indexnow.org/*' => Http::response('', 200)]);

        $this->biens(range(200_000, 290_000, 10_000)); // 10 : publiée
        $fann = $this->quartier('fann');
        $this->biens(range(200_000, 280_000, 10_000), [], $fann); // 9 : non publiée

        $this->travelTo(CarbonImmutable::parse('2026-11-01 02:30:00'));
        $this->artisan('market-index:snapshot')->assertSuccessful();
        $avant = DB::table('market_index_snapshots')->orderBy('id')->get()->map(fn ($l) => (array) $l)->all();
        $this->assertNotEmpty($avant);
        $this->assertTrue(collect($avant)->every(fn ($l) => $l['period'] === '2026-10-01' && (int) $l['method_version'] === IndiceDesPrix::METHOD_VERSION));
        $this->assertSame(1, $this->notificationsDeLIndice());

        // Ce qui changerait le calcul : un prix, une case neuve, une case qui atteint le seuil.
        $this->travelTo(CarbonImmutable::parse('2026-10-20 10:00:00'));
        Property::query()->each(fn (Property $p) => $p->update(['price' => (float) $p->price + 5_000]));
        $this->biens(array_fill(0, 10, 900_000), ['type' => PropertyType::House], $this->quartier('point-e'));
        $this->bien(290_000, [], $fann);

        $this->travelTo(CarbonImmutable::parse('2026-11-02 08:00:00'));
        $this->artisan('market-index:snapshot', ['--period' => '2026-10'])->assertSuccessful();

        $apres = DB::table('market_index_snapshots')->orderBy('id')->get()->map(fn ($l) => (array) $l)->all();
        $this->assertSame($avant, $apres);
        $this->assertSame(1, $this->notificationsDeLIndice());
    }

    /** Les notifications IndexNow des pages de l'indice (les fiches modifiées en envoient d'autres). */
    private function notificationsDeLIndice(): int
    {
        $pages = ['https://www.takussan.com/fr/price-index', 'https://www.takussan.com/en/price-index'];

        return Http::recorded(fn ($r) => ($r->data()['urlList'] ?? null) === $pages)->count();
    }

    public function test_un_mois_inacheve_ou_futur_ne_se_fige_pas(): void
    {
        $this->biens(range(200_000, 290_000, 10_000));

        $this->artisan('market-index:snapshot', ['--period' => '2026-10'])->assertExitCode(2);
        $this->artisan('market-index:snapshot', ['--period' => '2027-01'])->assertExitCode(2);
        $this->artisan('market-index:snapshot', ['--period' => '2026-13'])->assertExitCode(2);

        $this->assertSame(0, MarketIndexSnapshot::query()->count());
    }

    /** TCK-3220 (P266.03) — un passage du 1ᵉʳ manqué se rattrape seul : la commande est planifiée du 1ᵉʳ au 3 (`PlanificationTest`). */
    public function test_un_passage_manque_le_premier_se_rattrape_le_deux_et_le_trois(): void
    {
        $this->biens(range(200_000, 290_000, 10_000));

        $this->travelTo(CarbonImmutable::parse('2026-11-03 23:59:59'));
        $this->artisan('market-index:snapshot')->assertSuccessful()->doesntExpectOutputToContain('reconstitué');

        $this->assertSame(['2026-10-01'], MarketIndexSnapshot::query()->distinct()->pluck('period')->map->toDateString()->all());
    }

    /**
     * TCK-3220 (P266.03) — passé le 3, l'échantillon n'est plus celui du mois : rien ne s'écrit sans l'option qui le
     * dit. Un instantané ne se réécrit jamais, l'erreur ne se déferait pas.
     */
    public function test_au_dela_du_trois_figer_demande_une_option_explicite(): void
    {
        $this->biens(range(200_000, 290_000, 10_000));

        $this->travelTo(CarbonImmutable::parse('2026-11-04 00:00:00'));
        foreach ([[], ['--period' => '2026-10']] as $options) {
            $this->artisan('market-index:snapshot', $options)->assertExitCode(2)->expectsOutputToContain('reconstitué');
        }
        $this->assertSame(0, MarketIndexSnapshot::query()->count());

        $this->travelTo(CarbonImmutable::parse('2026-11-12 09:00:00'));
        $this->artisan('market-index:snapshot', ['--period' => '2026-10', '--late' => true])
            ->assertSuccessful()->expectsOutputToContain('reconstitué');
        $this->assertGreaterThan(0, MarketIndexSnapshot::query()->count());

        // Déjà figé : rien à avertir ni à refuser.
        $this->artisan('market-index:snapshot', ['--period' => '2026-10'])
            ->assertSuccessful()->expectsOutputToContain('déjà figé')->doesntExpectOutputToContain('reconstitué');
    }
}
