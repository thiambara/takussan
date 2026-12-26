<?php

namespace Tests\Feature\Lease;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PropertyType;
use App\Models\Enums\RentPeriod;
use App\Models\Enums\SettingScope;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Setting;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Admin\PlatformSettingService;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\LeaseDefaults;
use App\Services\Lease\RentReviewService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\LaravelPdf\Facades\Pdf;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-2643 — `GET /api/leases/defaults?property_id=` : ce qu'un bail neuf reprend du bien, de
 * l'agence et de la plateforme, avec la SOURCE de chaque valeur (« depuis l'annonce », « réglage de
 * l'agence », « réglage de la plateforme »). Préremplir n'est pas imposer : rien n'est écrit.
 *
 * Décisions de la session (scratchpad `impl/lot2/decisions-2643.md`) : pénalité de retard à 0 par
 * défaut (1) ; le taux de commission de l'agence est une INFORMATION, jamais un terme du bail (3) ;
 * même autorisation que la création (4) ; indemnité bornée au domaine du bail, 0-12 (5) ; jour de
 * paiement 1, source plateforme (6) ; loyer prérempli seulement au mois (9).
 */
class LeaseDefaultsTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $agent;

    private User $bailleur;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = Agency::factory()->create(['commission_rate' => 8]);
        $this->agent = $this->agencyAgent($this->agence);
        $this->bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id]);
        $this->bien = $this->bien();
    }

    /** @param  array<string, mixed>  $attributs */
    private function bien(array $attributs = []): Property
    {
        return Property::factory()->create($attributs + [
            'user_id' => $this->bailleur->id,
            'agency_id' => $this->agence->id,
            'type' => PropertyType::Apartment,
            'contract_type' => ContractType::Rent,
            'rent_period' => RentPeriod::Monthly,
            'price' => 670_000,
            'currency' => 'XOF',
            'deposit_months' => 2,
            'advance_months' => 1,
            'agency_fee_months' => null,
            'monthly_charges' => 25_000,
        ]);
    }

    private function defaults(?User $qui = null, mixed $bienId = 'courant'): TestResponse
    {
        $this->actingAsApi($qui ?? $this->agent);
        $id = $bienId === 'courant' ? $this->bien->id : $bienId;

        return $this->getJson('/api/leases/defaults'.($id === null ? '' : '?property_id='.$id));
    }

    private function reglageDAgence(string $cle, mixed $valeur): void
    {
        Setting::query()->create(['key' => $cle, 'value' => ['value' => $valeur], 'scope' => SettingScope::Agency, 'scope_id' => $this->agence->id]);
    }

    public function test_deux_mois_de_caution_donnent_deux_fois_le_loyer_depuis_l_annonce(): void
    {
        $this->defaults()->assertOk()
            ->assertJsonPath('data.monthly_rent', ['value' => 670000, 'source' => 'property'])
            ->assertJsonPath('data.deposit_months', ['value' => 2, 'source' => 'property'])
            ->assertJsonPath('data.deposit_amount', ['value' => 1340000, 'source' => 'property'])
            ->assertJsonPath('data.monthly_charges', ['value' => 25000, 'source' => 'property'])
            ->assertJsonPath('data.advance_months', ['value' => 1, 'source' => 'property'])
            ->assertJsonPath('data.type', 'residential_rent')
            ->assertJsonPath('data.currency', 'XOF');
    }

    /**
     * P281.10 (TCK-3477) — le total à l'entrée se calcule sur les valeurs SAISIES du bail (TCK-2643) : `entry_cost`,
     * lu sur le bien et dans sa devise, contredisait les montants tus d'un bien affiché dans une autre devise.
     */
    public function test_le_cout_d_entree_du_bien_n_est_pas_un_defaut_du_bail(): void
    {
        $this->assertArrayNotHasKey('entry_cost', $this->defaults()->assertOk()->json('data'));
    }

    public function test_la_penalite_de_retard_vient_de_l_agence_puis_du_catalogue(): void
    {
        $this->defaults()->assertOk()
            ->assertJsonPath('data.late_fee_percent', ['value' => 0, 'source' => 'platform'])
            ->assertJsonPath('data.late_fee_grace_days', ['value' => 0, 'source' => 'platform']);

        $this->reglageDAgence('lease.late_fee_percent', 5);
        $this->reglageDAgence('lease.late_fee_grace_days', 5);

        $this->defaults()->assertOk()
            ->assertJsonPath('data.late_fee_percent', ['value' => 5, 'source' => 'agency'])
            ->assertJsonPath('data.late_fee_grace_days', ['value' => 5, 'source' => 'agency']);
    }

    /**
     * r6 (vérification de TCK-2643) — une ligne d'agence qui ne porte aucune valeur n'est pas un
     * réglage de l'agence : la valeur ET la source retombent sur la plateforme, jamais « 0, agence ».
     *
     * @param  array<mixed>  $stocke
     */
    #[DataProvider('lignesDAgenceSansValeur')]
    public function test_une_ligne_d_agence_sans_valeur_retombe_sur_la_plateforme(array $stocke): void
    {
        app(PlatformSettingService::class)->bulkUpdate(
            ['lease.late_fee_percent' => 3, 'lease.late_fee_grace_days' => 4],
            User::factory()->create(),
        );
        foreach (['lease.late_fee_percent', 'lease.late_fee_grace_days', 'lease.rent_review_max_pct'] as $cle) {
            Setting::query()->create(['key' => $cle, 'value' => $stocke, 'scope' => SettingScope::Agency, 'scope_id' => $this->agence->id]);
        }

        $this->defaults()->assertOk()
            ->assertJsonPath('data.late_fee_percent', ['value' => 3, 'source' => 'platform'])
            ->assertJsonPath('data.late_fee_grace_days', ['value' => 4, 'source' => 'platform'])
            ->assertJsonPath('data.rent_review_max_pct.source', 'platform');
    }

    /** @return array<string, array{0: array<mixed>}> */
    public static function lignesDAgenceSansValeur(): array
    {
        return [
            'enveloppe value nulle' => [['value' => null]],
            'objet vide' => [[]],
        ];
    }

    /**
     * r6, r1 de la vérification de 65d3142b6 — UNE règle pour la valeur et pour la source
     * (`ScopedSetting::numericAgencyValue`) : une ligne d'agence sous le plancher du catalogue n'est pas
     * un réglage. `{"value": 0}` sur l'indemnité (`min:1`) et la révision (`gt:0`) rend le global ET la
     * source « platform » — le formulaire n'annonce plus un réglage de l'agence que le résolveur ignore.
     * Sur la pénalité de retard et l'indemnité de départ (`min:0`, TCK-2842), 0 est un réglage valable :
     * « pas de pénalité », « aucune indemnité », de l'agence.
     * Une ligne héritée négative y est sous le plancher : le catalogue reprend la main.
     */
    public function test_une_ligne_d_agence_sous_le_plancher_n_est_pas_un_reglage_de_l_agence(): void
    {
        app(PlatformSettingService::class)->bulkUpdate([
            EarlyTerminationService::SETTING_KEY => 7,
            RentReviewService::SETTING_KEY => 12.5,
            'lease.late_fee_percent' => 3,
            'lease.late_fee_grace_days' => 4,
        ], User::factory()->create());
        foreach ([EarlyTerminationService::SETTING_KEY, RentReviewService::SETTING_KEY, 'lease.late_fee_percent'] as $cle) {
            $this->reglageDAgence($cle, 0);
        }
        $this->reglageDAgence('lease.late_fee_grace_days', -2);

        $this->defaults()->assertOk()
            ->assertJsonPath('data.early_termination_penalty_months', ['value' => 0, 'source' => 'agency'])
            ->assertJsonPath('data.rent_review_max_pct', ['value' => 12.5, 'source' => 'platform'])
            ->assertJsonPath('data.late_fee_percent', ['value' => 0, 'source' => 'agency'])
            ->assertJsonPath('data.late_fee_grace_days', ['value' => 4, 'source' => 'platform']);
    }

    public function test_l_indemnite_et_la_revision_disent_leur_source(): void
    {
        $this->defaults()->assertOk()
            ->assertJsonPath('data.early_termination_penalty_months', ['value' => EarlyTerminationService::SETTING_DEFAULT_MONTHS, 'source' => 'platform'])
            ->assertJsonPath('data.rent_review_max_pct.source', 'platform')
            ->assertJsonPath('data.payment_day', ['value' => 1, 'source' => 'platform']);

        $this->reglageDAgence('lease.rent_review_max_pct', 8);
        $this->defaults()->assertOk()->assertJsonPath('data.rent_review_max_pct', ['value' => 8, 'source' => 'agency']);
    }

    /** Une ligne écrite avant la borne (TCK-2842 : 12, celle du bail) : la valeur préremplie ne doit pas faire refuser le POST. */
    public function test_une_indemnite_d_agence_au_dela_de_douze_mois_est_ramenee_a_douze(): void
    {
        $this->reglageDAgence(EarlyTerminationService::SETTING_KEY, 18);

        $this->defaults()->assertOk()
            ->assertJsonPath('data.early_termination_penalty_months', ['value' => 12, 'source' => 'agency']);
    }

    /**
     * P304.05 (TCK-3618) — un bien sans agence : le bail entre dans l'agence de l'appelant, et les réglages lus sont
     * ceux de cette agence-là, pas ceux de la plateforme.
     */
    public function test_pour_un_bien_sans_agence_les_reglages_sont_ceux_de_l_agence_du_bail(): void
    {
        $this->bien = $this->bien(['agency_id' => null]);
        foreach (['lease.late_fee_percent' => 5, 'lease.late_fee_grace_days' => 6, EarlyTerminationService::SETTING_KEY => 4, RentReviewService::SETTING_KEY => 8] as $cle => $valeur) {
            $this->reglageDAgence($cle, $valeur);
        }

        $this->defaults($this->bailleur)->assertOk()
            ->assertJsonPath('data.late_fee_percent', ['value' => 5, 'source' => 'agency'])
            ->assertJsonPath('data.late_fee_grace_days', ['value' => 6, 'source' => 'agency'])
            ->assertJsonPath('data.early_termination_penalty_months', ['value' => 4, 'source' => 'agency'])
            ->assertJsonPath('data.rent_review_max_pct', ['value' => 8, 'source' => 'agency'])
            ->assertJsonPath('data.can_edit_agency_settings', false);

        $bail = $this->postJson('/api/leases', [
            'property_id' => $this->bien->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'added_by_id' => $this->bailleur->id])->id,
            'type' => 'residential_rent',
            'start_date' => now()->addDays(5)->toDateString(),
            'monthly_rent' => 670_000,
        ])->assertCreated()->json('data.id');
        $this->assertSame($this->agence->id, (int) Lease::query()->findOrFail($bail)->agency_id);

        // Au personnel sur son propre bien sans agence, le taux de commission se tait : la création refuserait une commission.
        $this->bien = $this->bien(['agency_id' => null, 'user_id' => $this->agent->id]);
        $lus = $this->defaults()->assertOk()->assertJsonPath('data.late_fee_percent.value', 5)->json('data');
        $this->assertArrayNotHasKey('agency_commission_rate', $lus);
    }

    /** Le corps d'une création qui tait tous ses termes. @return array<string, mixed> */
    private function bailMuet(string $type = 'residential_rent'): array
    {
        return [
            'property_id' => $this->bien->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
            'type' => $type,
            'start_date' => now()->addDays(5)->toDateString(),
        ];
    }

    /** @param  array<string, mixed>  $corps */
    private function creer(array $corps): Lease
    {
        return Lease::query()->findOrFail($this->actingAsApi($this->agent)->postJson('/api/leases', $corps)->assertCreated()->json('data.id'));
    }

    private function reglagesDeLAgence(): void
    {
        foreach (['lease.late_fee_percent' => 5, 'lease.late_fee_grace_days' => 6, EarlyTerminationService::SETTING_KEY => 4, RentReviewService::SETTING_KEY => 8] as $cle => $valeur) {
            $this->reglageDAgence($cle, $valeur);
        }
    }

    /** P304.02 (TCK-3620) — terme par terme, ce que la lecture propose est ce que la création écrit quand la demande se tait. */
    public function test_chaque_terme_tu_par_la_demande_est_celui_que_la_lecture_propose(): void
    {
        $this->reglagesDeLAgence();
        $lus = $this->defaults()->assertOk()->json('data');

        $bail = $this->creer($this->bailMuet());

        foreach (LeaseDefaults::TERMES_D_UNE_LOCATION as $terme) {
            $this->assertNotNull($lus[$terme]['value'], $terme);
            $this->assertEquals($lus[$terme]['value'], $bail->{$terme}, $terme);
        }
        $this->assertEquals([670_000, 25_000, 1_340_000, 5, 6, 4], [
            $bail->monthly_rent, $bail->monthly_charges, $bail->deposit_amount, $bail->late_fee_percent, $bail->late_fee_grace_days, $bail->early_termination_penalty_months,
        ]);
        $this->assertNull($bail->sale_price);
    }

    public function test_une_valeur_envoyee_gagne_zero_et_null_compris(): void
    {
        $this->reglagesDeLAgence();

        $bail = $this->creer(['monthly_charges' => null, 'deposit_amount' => 0, 'payment_day' => null, 'late_fee_percent' => 0,
            'late_fee_grace_days' => null, 'early_termination_penalty_months' => 0, 'rent_review_max_pct' => null, 'notice_period_days' => 90] + $this->bailMuet());

        $this->assertSame([null, 0, null, 0, null, 0, null, 90], [
            $bail->monthly_charges, (int) $bail->deposit_amount, $bail->payment_day, (int) $bail->late_fee_percent,
            $bail->late_fee_grace_days, $bail->early_termination_penalty_months, $bail->rent_review_max_pct, $bail->notice_period_days,
        ]);
    }

    /** La caution se dit en mois de loyer : celle d'un loyer négocié suit ce loyer, comme au formulaire. */
    public function test_la_caution_tue_vaut_les_mois_du_bien_au_loyer_du_bail(): void
    {
        $this->assertEquals(1_200_000, $this->creer(['monthly_rent' => 600_000] + $this->bailMuet())->deposit_amount);
    }

    public function test_une_vente_ne_reprend_que_son_prix_et_son_jour_de_paiement(): void
    {
        $this->reglagesDeLAgence();
        $this->bien = $this->bien(['contract_type' => ContractType::Sale, 'rent_period' => null, 'price' => 45_000_000]);

        $bail = $this->creer($this->bailMuet('sale'));

        $this->assertEquals(45_000_000, $bail->sale_price);
        $this->assertSame(1, $bail->payment_day);
        foreach (array_diff(LeaseDefaults::TERMES_D_UNE_LOCATION, ['payment_day']) as $terme) {
            $this->assertNull($bail->{$terme}, $terme);
        }
    }

    /** ADR-0110 § 10 — loyer et caution viennent de la candidature, jamais du bien ; le reste vient du bien et de l'agence. */
    public function test_les_termes_de_la_candidature_gardent_leur_priorite(): void
    {
        $this->reglagesDeLAgence();
        $corps = $this->bailMuet();
        $candidature = Booking::factory()->create([
            'property_id' => $this->bien->id, 'agency_id' => $this->agence->id, 'customer_id' => $corps['tenant_id'],
            'kind' => BookingKind::Application, 'status' => BookingStatus::Confirmed, 'currency' => 'XOF',
            'total_amount' => 600_000, 'security_deposit_amount' => 600_000,
            'start_date' => now()->addDays(5)->toDateString(), 'end_date' => now()->addYear()->toDateString(),
        ]);

        $bail = $this->creer(['booking_id' => $candidature->id] + $corps);
        $this->assertEquals([600_000, 600_000, 25_000, 5, 6], [
            $bail->monthly_rent, $bail->deposit_amount, $bail->monthly_charges, $bail->late_fee_percent, $bail->late_fee_grace_days,
        ]);

        // Une caution que la candidature ne dit pas ne se devine pas sur le bien.
        $candidature->forceFill(['security_deposit_amount' => null])->save();
        $this->assertNull($this->creer(['booking_id' => $candidature->id] + $corps)->deposit_amount);
    }

    public function test_l_apercu_du_contrat_imprime_les_termes_que_la_creation_ecrirait(): void
    {
        $this->reglagesDeLAgence();
        $pdf = Pdf::fake();

        $this->actingAsApi($this->agent)->post('/api/leases/contract-preview', $this->bailMuet())->assertOk();

        $html = (string) $pdf->html;
        $this->assertStringContainsString('après un délai de grâce de 6 jour(s)', $html);
        $this->assertMatchesRegularExpression('/1\D{1,3}340\D{1,3}000/u', $html, 'la caution');
        $this->assertSame(0, Lease::query()->count());
    }

    /** TCK-3867 (P333.04) — sans taux, la clé reste (0 % s'applique) ; le réglage ne s'ouvre qu'à l'admin. */
    public function test_un_taux_d_agence_non_regle_se_lit_nul_et_dit_qui_le_regle(): void
    {
        $this->agence->update(['commission_rate' => null]);

        $this->defaults()->assertOk()
            ->assertJsonPath('data.agency_commission_rate', null)
            ->assertJsonPath('data.can_edit_commission_rate', false);
        $this->defaults($this->agencyAdmin($this->agence))->assertOk()
            ->assertJsonPath('data.agency_commission_rate', null)
            ->assertJsonPath('data.can_edit_commission_rate', true);
        $this->assertArrayNotHasKey('can_edit_commission_rate', $this->defaults($this->bailleur)->assertOk()->json('data'));

        $this->agence->update(['commission_rate' => 0]);
        $this->defaults()->assertOk()->assertJsonPath('data.agency_commission_rate', ['value' => 0, 'source' => 'agency']);
    }

    public function test_le_taux_de_l_agence_est_dit_au_personnel_et_tu_au_bailleur(): void
    {
        $this->defaults()->assertOk()
            ->assertJsonPath('data.agency_commission_rate', ['value' => 8, 'source' => 'agency']);

        $reponse = $this->defaults($this->bailleur)->assertOk();
        $this->assertArrayNotHasKey('agency_commission_rate', $reponse->json('data'));
        // Le taux ne devient jamais un terme du bail (décision 3) : il n'est pas offert à l'envoi.
        $this->assertArrayNotHasKey('commission_rate', $reponse->json('data'));
    }

    public function test_hors_de_l_agence_du_bien_le_refus_est_le_meme_que_pour_un_bien_absent(): void
    {
        $etranger = $this->agencyAgent(Agency::factory()->create());

        $this->defaults($etranger)->assertForbidden();
        $this->defaults($this->agent, 999_999)->assertForbidden();
        $this->defaults($this->agent, null)->assertForbidden();
        $this->defaults($this->agent, 'abc')->assertForbidden();
    }

    public function test_un_autre_bailleur_de_l_agence_est_refuse(): void
    {
        $autre = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autre->id, 'agency_id' => $this->agence->id]);

        $this->defaults($autre)->assertForbidden();
    }

    /**
     * Être du personnel de l'agence du bien ne suffit pas : il faut aussi `leases.create`. Sans ce
     * test, retirer la capacité de `LeasePolicy::createOn()` restait vert (ablation a2, lot de clôture).
     */
    public function test_un_agent_de_l_agence_sans_la_capacite_de_creer_un_bail_est_refuse(): void
    {
        $this->defaults($this->agentWithout($this->agence, Capability::LeasesCreate))->assertForbidden();
    }

    /** Le bailleur bloqué dans l'agence du bien n'ouvre plus de bail (ablation a5, lot de clôture). */
    public function test_le_bailleur_bloque_dans_l_agence_du_bien_est_refuse(): void
    {
        $this->defaults($this->bailleur)->assertOk();

        OwnerProfile::query()->where('user_id', $this->bailleur->id)->where('agency_id', $this->agence->id)
            ->update(['status' => OwnerProfileStatus::Blocked->value]);

        $this->defaults($this->bailleur)->assertForbidden();
    }

    public function test_un_bien_loue_a_l_annee_ne_preremplit_pas_le_loyer_mensuel(): void
    {
        $this->bien = $this->bien(['rent_period' => RentPeriod::Yearly, 'price' => 6_000_000]);

        $this->defaults()->assertOk()
            ->assertJsonPath('data.monthly_rent', null)
            ->assertJsonPath('data.deposit_amount', null)
            ->assertJsonPath('data.property_price', ['amount' => 6000000, 'period' => 'yearly', 'contract_type' => 'rent']);
    }

    public function test_un_bien_a_vendre_preremplit_une_vente(): void
    {
        $this->bien = $this->bien(['contract_type' => ContractType::Sale, 'rent_period' => null, 'price' => 45_000_000]);

        $this->defaults()->assertOk()
            ->assertJsonPath('data.type', 'sale')
            ->assertJsonPath('data.sale_price', ['value' => 45000000, 'source' => 'property'])
            ->assertJsonPath('data.monthly_rent', null);
    }

    public function test_un_bureau_preremplit_un_bail_commercial(): void
    {
        $this->bien = $this->bien(['type' => PropertyType::Office]);

        $this->defaults()->assertOk()->assertJsonPath('data.type', 'commercial_rent');
    }

    /**
     * TCK-2734 — l'étape « Vérifier » dit combien de candidatures ouvertes le bail fermera : avec leur
     * client, celles du futur locataire (réservation d'origine comprise) se complétant au lieu d'être
     * refusées.
     */
    public function test_les_candidatures_ouvertes_du_bien_sont_nommees_avec_leur_client(): void
    {
        $ouvertes = collect([BookingStatus::Pending, BookingStatus::Confirmed])->map(function (BookingStatus $statut) {
            $client = Customer::factory()->create(['agency_id' => $this->agence->id]);
            $b = Booking::factory()->create([
                'property_id' => $this->bien->id,
                'agency_id' => $this->agence->id,
                'customer_id' => $client->id,
                'kind' => BookingKind::Application,
                'status' => $statut,
                'start_date' => now()->addDays(5)->toDateString(),
                'end_date' => now()->addYear()->toDateString(),
            ]);

            return ['id' => $b->id, 'customer_id' => $client->id];
        });
        Booking::factory()->create([
            'property_id' => $this->bien->id,
            'agency_id' => $this->agence->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
            'kind' => BookingKind::Application,
            'status' => BookingStatus::Rejected,
            'start_date' => now()->addDays(5)->toDateString(),
            'end_date' => now()->addYear()->toDateString(),
        ]);

        $this->assertSame($ouvertes->all(), $this->defaults()->assertOk()->json('data.open_applications'));
    }

    /**
     * TCK-3540 (P300.07, validé sur délégation) — les visites à venir du bien, que CET agent peut annuler : l'écran les
     * montre avant la signature. Rien n'est annulé par la lecture ; une visite cochée s'annule par son geste, et son
     * visiteur est prévenu une fois.
     */
    public function test_les_visites_a_venir_se_lisent_avant_la_signature_et_s_annulent_une_par_une(): void
    {
        Notification::fake();
        $visiteur = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $visite = fn (array $a) => PropertyVisit::factory()->create($a + [
            'property_id' => $this->bien->id, 'agent_id' => $this->agent->id, 'visitor_id' => $visiteur->id, 'customer_id' => null,
            'visitor_name' => 'Awa Ndiaye', 'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3), 'preferred_window' => null,
        ]);
        $cochee = $visite([]);
        $client = Customer::factory()->create(['agency_id' => $this->agence->id, 'first_name' => 'Ibou', 'last_name' => 'Sarr']);
        $gardee = $visite(['status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(5), 'customer_id' => $client->id, 'visitor_id' => null, 'visitor_name' => null]);
        $visite(['scheduled_at' => now()->subDay()]);
        $visite(['status' => VisitStatus::Cancelled]);
        $visite(['property_id' => $this->bien()->id]);

        $lues = $this->defaults()->assertOk()->json('data.upcoming_visits');
        $this->assertSame([[$cochee->id, 'Awa Ndiaye', 'confirmed'], [$gardee->id, 'Ibou Sarr', 'scheduled']],
            array_map(fn (array $v) => [$v['id'], $v['name'], $v['status']], $lues));
        $this->assertSame(['id', 'name', 'status', 'scheduled_at', 'preferred_window'], array_keys($lues[0]));

        $this->postJson("/api/property-visits/{$cochee->id}/cancel")->assertOk();
        $this->assertSame([$gardee->id], array_column($this->defaults()->json('data.upcoming_visits'), 'id'));
        $this->assertSame(VisitStatus::Scheduled, $gardee->refresh()->status);
        Notification::assertSentToTimes($visiteur, CodedNotification::class, 1);

        // Le bailleur crée un bail sur son bien d'agence ; il n'annule pas les visites de l'agence.
        $this->assertSame([], $this->defaults($this->bailleur)->assertOk()->json('data.upcoming_visits'));
    }

    /** TCK-3540 — le locataire d'un renouvellement est déjà dans les lieux, et une vente ne loue rien : liste vide. */
    public function test_ni_un_renouvellement_ni_une_vente_ne_proposent_d_annuler_des_visites(): void
    {
        $visite = fn (Property $bien) => PropertyVisit::factory()->create([
            'property_id' => $bien->id, 'agent_id' => $this->agent->id, 'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3),
        ]);
        $visite($this->bien);
        $aVendre = $this->bien(['contract_type' => ContractType::Sale, 'rent_period' => null]);
        $visite($aVendre);
        $bail = fn (array $a = []) => Lease::factory()->create($a + [
            'property_id' => $this->bien->id, 'agency_id' => $this->agence->id, 'landlord_id' => $this->bailleur->id,
            'type' => LeaseType::ResidentialRent, 'status' => LeaseStatus::Draft,
        ]);
        $neuf = $bail();
        $renouvele = $bail(['renewed_from_lease_id' => $neuf->id]);
        $vente = $bail(['type' => LeaseType::Sale]);
        $ailleurs = $bail(['property_id' => $aVendre->id, 'renewed_from_lease_id' => $neuf->id]);

        $compte = fn (int $bienId, string $suite = '') => count($this->defaults(null, $bienId.$suite)->assertOk()->json('data.upcoming_visits'));
        $this->assertSame(1, $compte($this->bien->id));
        $this->assertSame(1, $compte($this->bien->id, '&lease_id='.$neuf->id));
        $this->assertSame(0, $compte($this->bien->id, '&lease_id='.$renouvele->id));
        $this->assertSame(0, $compte($this->bien->id, '&lease_id='.$vente->id));
        $this->assertSame(0, $compte($aVendre->id));
        // Le bail d'un autre bien ne dit rien de celui-ci.
        $this->assertSame(1, $compte($this->bien->id, '&lease_id='.$ailleurs->id));
    }
}
