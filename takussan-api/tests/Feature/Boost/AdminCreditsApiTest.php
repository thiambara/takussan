<?php

namespace Tests\Feature\Boost;

use App\Models\Activity;
use App\Models\Address;
use App\Models\Agency;
use App\Models\BoostProduct;
use App\Models\CreditLot;
use App\Models\CreditMovement;
use App\Models\Enums\BoostKind;
use App\Models\Enums\BoostStatus;
use App\Models\Enums\CreditLotOrigin;
use App\Models\Enums\CreditMovementType; // TCK-3049
use App\Models\GeoCity;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Models\User;
use App\Services\Boost\BoostLifecycle;
use App\Services\Boost\BoostPurchaseService;
use App\Services\Credits\CreditLedger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * TCK-633 lot F (ADR-0061 §4, §5, §10 ; AC16) — la console : catalogue, portefeuilles, ajustements
 * motivés et journalisés, annulation avec ou sans remboursement, Vedette offerte, statistiques.
 */
class AdminCreditsApiTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agency = Agency::factory()->create(['name' => 'Agence Teranga']);
        app(CreditLedger::class)->grant($this->agency, CreditLotOrigin::Welcome, 100, now()->addDays(30));
    }

    public function test_seul_le_super_admin_entre(): void
    {
        $this->actingAsRole('agency_admin', ['agency' => $this->agency]);

        $this->getJson('/api/admin/credit-wallets')->assertForbidden();
        $this->postJson("/api/admin/credit-wallets/{$this->agency->id}/adjustments", ['amount' => 10, 'reason' => 'Geste commercial'])->assertForbidden();
    }

    public function test_le_catalogue_se_regle_et_se_journalise(): void
    {
        $this->actingAsRole('super_admin');
        $bump = BoostProduct::query()->where('kind', 'bump')->sole();

        $this->getJson('/api/admin/boost-products')->assertOk()->assertJsonCount(6, 'data');
        $this->patchJson("/api/admin/boost-products/{$bump->id}", ['price_credits' => 8, 'is_active' => false])
            ->assertOk()->assertJsonPath('data.price_credits', 8)->assertJsonPath('data.is_active', false);
        $this->postJson('/api/admin/boost-products', ['kind' => 'featured', 'duration_days' => 60, 'price_credits' => 100])
            ->assertCreated()->assertJsonPath('data.duration_days', 60);
        $this->postJson('/api/admin/boost-products', ['kind' => 'badge', 'duration_days' => 7, 'price_credits' => 10])
            ->assertStatus(422)->assertJsonValidationErrors('variant');
        $this->postJson('/api/admin/boost-products', ['kind' => 'featured', 'duration_days' => 7, 'price_credits' => 1])
            ->assertStatus(422)->assertJsonValidationErrors('duration_days');

        $this->assertTrue(Activity::query()->where('event', 'super_admin_boost_product_updated')->exists());
        $this->assertTrue(Activity::query()->where('event', 'super_admin_boost_product_created')->exists());
    }

    public function test_un_ajustement_exige_un_motif_et_se_journalise(): void
    {
        $this->actingAsRole('super_admin');
        $url = "/api/admin/credit-wallets/{$this->agency->id}/adjustments";

        $this->postJson($url, ['amount' => 50])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->postJson($url, ['amount' => 0, 'reason' => 'Geste commercial'])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->postJson($url, ['amount' => 50, 'reason' => 'Geste commercial'])->assertOk()->assertJsonPath('data.balance', 150);
        $this->postJson($url, ['amount' => -30, 'reason' => 'Correction d’erreur'])->assertOk()->assertJsonPath('data.balance', 120);
        $this->postJson($url, ['amount' => -1000, 'reason' => 'Correction d’erreur'])
            ->assertStatus(422)->assertJsonPath('code', 'credits.insufficient');

        $this->assertSame(1, CreditLot::query()->where('origin', CreditLotOrigin::AdminGrant)->count());
        $this->assertSame(2, Activity::query()->where('event', 'super_admin_credits_adjusted')->count());
        $this->assertSame([], app(CreditLedger::class)->invariantViolations());

        $this->getJson("/api/admin/credit-wallets/{$this->agency->id}")
            ->assertOk()->assertJsonPath('data.balance', 120)->assertJsonPath('data.agency.name', 'Agence Teranga');
        $this->getJson('/api/admin/credit-wallets?search=teranga')
            ->assertOk()->assertJsonPath('data.0.id', $this->agency->id)->assertJsonPath('data.0.balance', 120);
    }

    public function test_annuler_avec_ou_sans_remboursement(): void
    {
        $operateur = $this->actingAsRole('super_admin');
        [$rembourse, $sec] = $this->deuxVedettes();

        $this->postJson("/api/admin/boosts/{$rembourse->id}/cancel", ['refund' => true])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->postJson("/api/admin/boosts/{$rembourse->id}/cancel", ['refund' => true, 'reason' => 'Annonce en double'])
            ->assertOk()->assertJsonPath('data.status', 'refunded');
        $this->postJson("/api/admin/boosts/{$sec->id}/cancel", ['refund' => false, 'reason' => 'Contenu trompeur'])
            ->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson("/api/admin/boosts/{$sec->id}/cancel", ['refund' => false, 'reason' => 'Contenu trompeur'])
            ->assertStatus(422)->assertJsonPath('code', 'boost.not_live');

        $this->assertSame(1, CreditLot::query()->where('origin', CreditLotOrigin::Refund)->count());
        $this->assertSame($operateur->id, PropertyBoost::query()->find($sec->id)->cancelled_by_id);
        $this->assertSame(2, Activity::query()->where('event', 'super_admin_boost_cancelled')->count());
        $this->getJson('/api/admin/boosts?filter[status]=cancelled')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_une_vedette_offerte_ne_coute_rien_et_porte_son_motif(): void
    {
        $this->actingAsRole('super_admin');
        $property = Property::factory()->published()->create(['agency_id' => $this->agency->id]);
        $offre = BoostProduct::query()->where('kind', 'featured')->where('duration_days', 15)->sole();

        $this->postJson("/api/admin/properties/{$property->id}/offered-boost", ['product_id' => $offre->id, 'reason' => 'Lancement de l’agence'])
            ->assertCreated()->assertJsonPath('data.offered', true)->assertJsonPath('data.price_credits', 0)
            ->assertJsonPath('data.offer_reason', 'Lancement de l’agence');

        $this->assertSame(1, CreditMovement::query()->count(), 'seul l’octroi de bienvenue');
        $this->assertTrue((bool) $property->fresh()->featured);
        $this->assertTrue(Activity::query()->where('event', 'super_admin_boost_offered')->exists());
    }

    public function test_les_statistiques_rendent_le_taux_de_clic(): void
    {
        $this->actingAsRole('super_admin');
        [$vedette] = $this->deuxVedettes();
        DB::table('property_boost_daily_stats')->insert([
            ['property_boost_id' => $vedette->id, 'date' => now()->toDateString(), 'impressions' => 200, 'clicks' => 10, 'created_at' => now(), 'updated_at' => now()],
            ['property_boost_id' => $vedette->id, 'date' => now()->subDay()->toDateString(), 'impressions' => 100, 'clicks' => 5, 'created_at' => now(), 'updated_at' => now()],
        ]);

        // TCK-3048 — une ligne par jour de la fenêtre, zéros compris (7 jours, dont 2 avec des données).
        $this->getJson('/api/admin/boost-stats?from='.now()->subDays(6)->toDateString().'&to='.now()->toDateString())
            ->assertOk()
            ->assertJsonCount(7, 'data')
            ->assertJsonPath('totals.impressions', 300)
            ->assertJsonPath('totals.clicks', 15)
            ->assertJsonPath('totals.ctr', 0.05);
    }

    public function test_une_fenetre_de_plus_de_92_jours_est_refusee_par_son_code(): void
    {
        $this->actingAsRole('super_admin');

        $this->getJson('/api/admin/boost-stats?from='.now()->subDays(93)->toDateString().'&to='.now()->toDateString())
            ->assertStatus(422)->assertJsonPath('code', 'boost.stats_window_too_wide');
        $this->getJson('/api/admin/boost-stats?from='.now()->subDays(92)->toDateString().'&to='.now()->toDateString())
            ->assertOk();
    }

    /** TCK-3048 (AC5) — dix jours dont trois avec des données : dix lignes, les sept autres à zéro, dans l'ordre. */
    public function test_la_mesure_garde_les_jours_a_zero(): void
    {
        $this->actingAsRole('super_admin');
        [$vedette] = $this->deuxVedettes();
        $ligne = fn (string $jour, int $impressions, int $clics) => [
            'property_boost_id' => $vedette->id, 'date' => $jour, 'impressions' => $impressions, 'clicks' => $clics, 'created_at' => now(), 'updated_at' => now(),
        ];
        DB::table('property_boost_daily_stats')->insert([$ligne('2026-11-02', 100, 4), $ligne('2026-11-05', 50, 1), $ligne('2026-11-10', 30, 0)]);

        $reponse = $this->getJson('/api/admin/boost-stats?from=2026-11-01&to=2026-11-10')->assertOk()->assertJsonCount(10, 'data');

        $this->assertSame(
            ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10'],
            array_column($reponse->json('data'), 'date'),
        );
        $this->assertSame([0, 100, 0, 0, 50, 0, 0, 0, 0, 30], array_column($reponse->json('data'), 'impressions'));
        $this->assertSame(['date' => '2026-11-03', 'impressions' => 0, 'clicks' => 0, 'ctr' => 0], $reponse->json('data.2'));
        $reponse->assertJsonPath('totals.impressions', 180)->assertJsonPath('totals.clicks', 5);
    }

    /** TCK-3048 — la mesure dit les crédits des annonces sur la période : dépensés, et rendus. */
    public function test_la_mesure_compte_les_credits_des_annonces(): void
    {
        $this->actingAsRole('super_admin');
        [$vedette, $autre] = $this->deuxVedettes();
        $this->postJson("/api/admin/boosts/{$autre->id}/cancel", ['refund' => true, 'reason' => 'Annonce en double'])->assertOk();
        $rendu = (int) PropertyBoost::query()->findOrFail($autre->id)->refunded_credits;
        $this->assertGreaterThan(0, $rendu);

        $this->getJson('/api/admin/boost-stats?from='.now()->subDay()->toDateString().'&to='.now()->toDateString())
            ->assertOk()
            ->assertJsonPath('totals.credits_spent', $vedette->price_credits + $autre->price_credits)
            ->assertJsonPath('totals.credits_refunded', $rendu)
            ->assertJsonPath('spotlights.credits_spent', 0);
    }

    /** TCK-3048 — les ventes du mois par offre : un boost offert n'est pas une vente ; le mois d'avant ne compte pas. */
    public function test_les_offres_disent_leurs_ventes_et_leurs_credits_du_mois(): void
    {
        $this->travelTo('2026-11-14 10:00:00');
        $this->actingAsRole('super_admin');
        $sept = BoostProduct::query()->where('kind', 'featured')->where('duration_days', 7)->sole();
        $quinze = BoostProduct::query()->where('kind', 'featured')->where('duration_days', 15)->sole();
        $this->travelTo('2026-10-30 10:00:00');
        $this->deuxVedettes(); // le mois d'avant
        $this->travelTo('2026-11-14 10:00:00');
        [$vendue, $annulee] = $this->deuxVedettes();
        $offerte = Property::factory()->published()->create(['agency_id' => $this->agency->id]);
        $this->postJson("/api/admin/properties/{$offerte->id}/offered-boost", ['product_id' => $quinze->id, 'reason' => 'Lancement de l’agence'])->assertCreated();
        $this->postJson("/api/admin/boosts/{$annulee->id}/cancel", ['refund' => true, 'reason' => 'Annonce en double'])->assertOk();
        $rendu = (int) PropertyBoost::query()->findOrFail($annulee->id)->refunded_credits;

        $produits = collect($this->getJson('/api/admin/boost-products')->assertOk()->json('data'))->keyBy('id');

        $this->assertSame(2, $produits[$sept->id]['sold_this_month']);
        $this->assertSame(2 * $sept->price_credits - $rendu, $produits[$sept->id]['credits_this_month']);
        $this->assertSame(0, $produits[$quinze->id]['sold_this_month'], 'une Vedette offerte n’est pas une vente');
        $this->assertSame(0, $produits[$quinze->id]['credits_this_month']);
        $this->assertSame($vendue->price_credits, $sept->price_credits);
    }

    /**
     * TCK-3048 — la liste de la console : recherche (titre, référence, agence), `live`, compteurs du parc entier,
     * crédits du mois, et ce que l'annulation rendrait (jours pleins, crédits) ; `paused_at` d'un boost en pause.
     */
    public function test_la_liste_cherche_compte_et_chiffre_le_remboursement(): void
    {
        $this->travelTo('2026-11-14 10:00:00');
        $this->actingAsRole('super_admin');
        $offre = BoostProduct::query()->where('kind', 'featured')->where('duration_days', 7)->sole();
        $acheter = fn (string $titre, Agency $agence) => app(BoostPurchaseService::class)->purchase(
            Property::factory()->published()->create(['agency_id' => $agence->id, 'title' => $titre]), $offre, User::factory()->create(),
        );
        $autreAgence = Agency::factory()->create(['name' => 'Keur Immo Mbour']);
        app(CreditLedger::class)->grant($autreAgence, CreditLotOrigin::Welcome, 100, now()->addDays(30));
        $villa = $acheter('Villa F4 Saly Portudal', $this->agency);
        $studio = $acheter('Studio Plateau', $autreAgence);
        $pause = $acheter('Appartement Mermoz', $this->agency);
        PropertyBoost::query()->whereKey($pause->id)->update(['status' => 'paused', 'paused_at' => now(), 'remaining_seconds' => 3 * 86400 + 600, 'ends_at' => null]);
        $fini = $acheter('Duplex Almadies', $this->agency);
        PropertyBoost::query()->whereKey($fini->id)->update(['status' => 'ended', 'ended_at' => now()]);

        $this->travel(21)->hours(); // la Vedette de 7 jours a 6 j 3 h devant elle

        $tout = $this->getJson('/api/admin/boosts?filter[status]=live')->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('meta.counts.active', 2)
            ->assertJsonPath('meta.counts.paused', 1)
            ->assertJsonPath('meta.credits_spent_this_month', 4 * $offre->price_credits);
        $lignes = collect($tout->json('data'))->keyBy('id');
        $this->assertSame(6, $lignes[$villa->id]['refundable_days']);
        $this->assertSame(app(BoostLifecycle::class)->refundableCredits($villa->fresh()), $lignes[$villa->id]['refundable_credits']);
        $this->assertSame(3, $lignes[$pause->id]['refundable_days']);
        $this->assertNotNull($lignes[$pause->id]['paused_at']);
        $this->assertNull($lignes[$villa->id]['paused_at']);

        $this->getJson('/api/admin/boosts?filter[search]=SALY')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $villa->id);
        $this->getJson('/api/admin/boosts?filter[search]=keur immo')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $studio->id);
        $reference = Property::query()->findOrFail($studio->property_id)->reference_number;
        $this->getJson('/api/admin/boosts?filter[search]='.urlencode((string) $reference))->assertOk()->assertJsonPath('data.0.id', $studio->id);
        // Les compteurs disent le parc, jamais le filtre ; une fin ne s'y compte pas.
        $this->getJson('/api/admin/boosts?filter[status]=ended')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.counts.active', 2)->assertJsonPath('data.0.refundable_credits', null);
    }

    /** TCK-3048 (AC2) — « Offrir une Vedette » cherche des biens seulement : agence et ville, aucun compte lu. */
    public function test_la_recherche_restreinte_aux_biens_rend_agence_et_ville(): void
    {
        $this->actingAsRole('super_admin');
        $saly = GeoCity::factory()->create(['name' => 'Saly']);
        $bien = Property::factory()->published()->create(['agency_id' => $this->agency->id, 'title' => 'Villa F4 Saly Portudal']);
        Address::factory()->create(['addressable_type' => $bien->getMorphClass(), 'addressable_id' => $bien->id, 'geo_city_id' => $saly->id]);
        User::factory()->create(['first_name' => 'Villa', 'last_name' => 'Saly']);
        Agency::factory()->create(['name' => 'Villa Saly Immo']);

        $resultats = $this->getJson('/api/admin/search?type=property&q=villa saly')->assertOk()->json('data');

        $this->assertCount(1, $resultats);
        $this->assertSame(['type' => 'property', 'id' => $bien->id, 'label' => 'Villa F4 Saly Portudal'], array_intersect_key($resultats[0], array_flip(['type', 'id', 'label'])));
        $this->assertSame('Agence Teranga', $resultats[0]['agency']['name']);
        $this->assertSame('Saly', $resultats[0]['city']);
        $this->assertSame('available', $resultats[0]['status']);
        $this->getJson('/api/admin/search?type=user&q=villa')->assertStatus(422)->assertJsonValidationErrors('type');
        // Sans `type`, la recherche transverse reste entière.
        $this->assertContains('user', array_column($this->getJson('/api/admin/search?q=villa saly')->assertOk()->json('data'), 'type'));
    }

    // TCK-3049 — début : la liste chiffrée et triable, l'état des lots, le solde après chaque mouvement.

    /** TCK-3049 (AC4) — chiffres de tête sur tout l'ensemble, tri en liste blanche, dernier mouvement = l'opération entière. */
    public function test_la_liste_chiffre_trie_et_dit_le_dernier_mouvement(): void
    {
        $this->actingAsRole('super_admin');
        $ledger = app(CreditLedger::class);
        $baobab = Agency::factory()->create(['name' => 'Agence Baobab']);
        $ledger->grant($baobab, CreditLotOrigin::AdminGrant, 20, now()->addDays(5));
        $ledger->grant($baobab, CreditLotOrigin::AdminGrant, 300, now()->addDays(10));
        // 50 crédits pris sur deux lots : deux lignes au registre, une seule opération.
        $ledger->spend($baobab, 50, CreditMovementType::AdminDebit, null, null, 'Correction');
        $casamance = Agency::factory()->create(['name' => 'Agence Casamance']);
        $ledger->grant($casamance, CreditLotOrigin::AdminGrant, 10, now()->subDay());

        $reponse = $this->getJson('/api/admin/credit-wallets')->assertOk()
            ->assertJsonPath('meta.totals.in_circulation', 370)
            ->assertJsonPath('meta.totals.agencies_with_balance', 2)
            ->assertJsonPath('meta.totals.next_expiry.date', now()->addDays(10)->toDateString())
            ->assertJsonPath('meta.totals.next_expiry.credits', 270);
        $this->assertSame(['Agence Baobab', 'Agence Casamance', 'Agence Teranga'], array_column($reponse->json('data'), 'name'));
        $this->assertSame(['kind' => 'admin_debit', 'credits' => -50], array_intersect_key($reponse->json('data.0.last_movement'), ['kind' => 1, 'credits' => 1]));
        $this->assertNotNull($reponse->json('data.0.last_movement.at'));
        $reponse->assertJsonPath('data.1.balance', 0)->assertJsonPath('data.1.last_movement.kind', 'grant');

        $noms = fn (string $tri) => array_column($this->getJson('/api/admin/credit-wallets?sort='.$tri)->assertOk()->json('data'), 'name');
        $this->assertSame(['Agence Baobab', 'Agence Teranga', 'Agence Casamance'], $noms('-balance'));
        $this->assertSame(['Agence Baobab', 'Agence Teranga', 'Agence Casamance'], $noms('next_expiry'));
        $this->assertSame(['Agence Baobab', 'Agence Casamance', 'Agence Teranga'], $noms('name'));
        $this->getJson('/api/admin/credit-wallets?sort=balance')->assertStatus(422)->assertJsonValidationErrors('sort');
        $this->getJson('/api/admin/credit-wallets?sort[]=-balance')->assertStatus(422)->assertJsonValidationErrors('sort');

        // La recherche restreint la table, pas les chiffres de tête.
        $this->getJson('/api/admin/credit-wallets?search=teranga')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.totals.in_circulation', 370);
    }

    /**
     * Une opération qui touche deux lots écrit deux lignes, et l'horloge peut changer de seconde entre les deux (run
     * 51260921061 : −30 lu au lieu de −50). L'horloge avance ici à CHAQUE ligne : le dernier mouvement reste l'opération.
     */
    public function test_le_dernier_mouvement_reste_entier_quand_la_seconde_change_en_cours_d_operation(): void
    {
        $this->travelTo('2026-11-14 10:00:00');
        $this->actingAsRole('super_admin');
        $ledger = app(CreditLedger::class);
        $agence = Agency::factory()->create(['name' => 'Agence Baobab']);
        $ledger->grant($agence, CreditLotOrigin::AdminGrant, 20, now()->addDays(5));
        $ledger->grant($agence, CreditLotOrigin::AdminGrant, 300, now()->addDays(5));
        $dernier = fn (): array => array_intersect_key(
            $this->getJson('/api/admin/credit-wallets?search=baobab')->assertOk()->json('data.0.last_movement'),
            ['kind' => 1, 'credits' => 1],
        );
        CreditMovement::created(fn () => $this->travel(1)->seconds());

        $ledger->spend($agence, 50, CreditMovementType::AdminDebit, null, null, 'Correction');
        $this->assertSame(['kind' => 'admin_debit', 'credits' => -50], $dernier());

        // Le premier lot est vide, 270 restent sur le second : un octroi de plus, et la dépense entame deux lots.
        $boost = PropertyBoost::query()->create([
            'property_id' => Property::factory()->published()->create(['agency_id' => $agence->id])->id, 'agency_id' => $agence->id,
            'kind' => BoostKind::Featured, 'price_credits' => 275, 'duration_days' => 7, 'starts_at' => now(),
            'ends_at' => now()->addDays(7), 'status' => BoostStatus::Active,
        ]);
        $ledger->grant($agence, CreditLotOrigin::AdminGrant, 10, now()->addDays(6));
        $ledger->spend($agence, 275, CreditMovementType::Spend, $boost);
        $this->assertSame(['kind' => 'spend', 'credits' => -275], $dernier());
        $ledger->refund($boost, 275);
        $this->assertSame(['kind' => 'refund', 'credits' => 275], $dernier());

        $this->travel(10)->days();
        $this->assertSame(3, $ledger->expireDue());
        $this->assertSame(['kind' => 'expire', 'credits' => -280], $dernier());
    }

    /** TCK-3049 (AC3) — actif, consommé, expiré à moitié consommé (perdu = le reste) ; `balance_after` sur tout le journal. */
    public function test_le_portefeuille_dit_l_etat_des_lots_et_le_solde_apres_chaque_mouvement(): void
    {
        $this->actingAsRole('super_admin');
        $ledger = app(CreditLedger::class);
        $consomme = $ledger->grant($this->agency, CreditLotOrigin::AdminGrant, 60, now()->addDays(2));
        $ledger->spend($this->agency, 60, CreditMovementType::AdminDebit, null, null, 'Correction');
        $expire = $ledger->grant($this->agency, CreditLotOrigin::AdminGrant, 60, now()->addDays(3));
        $ledger->spend($this->agency, 48, CreditMovementType::AdminDebit, null, null, 'Correction');
        $this->travel(4)->days();
        $ledger->expireDue();

        $url = "/api/admin/credit-wallets/{$this->agency->id}";
        $reponse = $this->getJson($url)->assertOk()->assertJsonPath('data.balance', 100);
        $lots = collect($reponse->json('data.lots'))->keyBy('id');
        $etat = fn (array $lot) => [$lot['state'], $lot['remaining_amount'], $lot['initial_amount'], $lot['expired_credits']];
        $this->assertSame(['consumed', 0, 60, 0], $etat($lots[$consomme->id]));
        $this->assertSame(['expired', 0, 60, 12], $etat($lots[$expire->id]));
        $this->assertSame('active', $lots->firstWhere('origin', 'welcome')['state']);

        // Le dernier mouvement (l'expiration) laisse le solde ; le précédent, lu seul sur sa page, le solde d'avant.
        $this->getJson($url.'?per_page=1')->assertJsonPath('movements.0.type', 'expire')->assertJsonPath('movements.0.balance_after', 100)
            ->assertJsonPath('movements.0.lot.origin', 'admin_grant');
        $this->getJson($url.'?per_page=1&page=2')->assertJsonPath('movements.0.amount', -48)->assertJsonPath('movements.0.balance_after', 112);

        // Un lot échu que le balayage n'a pas encore soldé : expiré, et son reste perdu.
        $echu = $ledger->grant($this->agency, CreditLotOrigin::AdminGrant, 7, now()->subHour());
        $lot = collect($this->getJson($url)->assertOk()->json('data.lots'))->firstWhere('id', $echu->id);
        $this->assertSame(['expired', 7], [$lot['state'], $lot['expired_credits']]);
    }

    // TCK-3049 — fin.

    /**
     * Un acheteur quelconque : `purchase()` n'autorise pas (c'est le rôle de la FormRequest), et
     * `purchased_by_id` n'est lu que pour notifier.
     *
     * @return array{0: PropertyBoost, 1: PropertyBoost}
     */
    private function deuxVedettes(): array
    {
        $offre = BoostProduct::query()->where('kind', 'featured')->where('duration_days', 7)->sole();
        $achat = fn () => app(BoostPurchaseService::class)->purchase(
            Property::factory()->published()->create(['agency_id' => $this->agency->id]), $offre, User::factory()->create(),
        );

        return [$achat(), $achat()];
    }
}
