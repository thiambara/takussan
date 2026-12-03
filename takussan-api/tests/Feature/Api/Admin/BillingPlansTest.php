<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyType;
use App\Models\Plan;
use App\Models\Property;
use App\Services\Billing\AgencySubscriptionService;
use App\Services\Billing\QuotaResolver;
use App\Services\Reporting\PlatformReportingService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

class BillingPlansTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_assigning_a_new_plan_closes_previous_open_subscription(): void
    {
        $actor = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $free = $this->plan('free');
        $pro = $this->plan('pro');

        $this->postJson("/api/admin/agencies/{$agency->id}/subscription", ['plan_id' => $free->id])
            ->assertCreated()
            ->assertJsonPath('data.plan_id', $free->id);

        $this->postJson("/api/admin/agencies/{$agency->id}/subscription", ['plan_id' => $pro->id])
            ->assertCreated()
            ->assertJsonPath('data.plan_id', $pro->id);

        $this->assertSame(1, AgencySubscription::query()->where('agency_id', $agency->id)->whereNull('ended_at')->count());
        $this->assertDatabaseHas('agency_subscriptions', [
            'agency_id' => $agency->id,
            'plan_id' => $free->id,
            'status' => AgencySubscriptionStatus::Ended->value,
        ]);
        $this->assertTrue(Activity::query()
            ->where('event', 'super_admin_subscription_assigned')
            ->where('causer_id', $actor->id)
            ->exists());
    }

    public function test_quota_resolver_prefers_overrides_over_plan_values(): void
    {
        $agency = Agency::factory()->create();
        $plan = $this->plan('pro', [
            'platform_fee_pct' => 5,
            'limits' => ['max_active_listings' => 10, 'max_agents' => 5],
        ]);
        $subscription = AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $plan->id,
            'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now(),
            'current_period_end' => now()->addMonth(),
            'platform_fee_pct_override' => 2.5,
            'limits_override' => ['max_active_listings' => 3],
        ])->load('plan');

        $resolver = app(QuotaResolver::class);

        $this->assertSame(2.5, $resolver->effectivePlatformFeePct($subscription));

        // ⚠ On trie les clés avant de comparer, et ce n'est PAS un contournement.
        //
        // `assertSame` sur deux tableaux compare aussi l'ORDRE des clés. Ce test
        // passait tant que `plans.limits` était une colonne `json`, qui restitue les
        // clés dans l'ordre d'insertion. Depuis ADR-0020 la colonne est `jsonb`, qui
        // NORMALISE cet ordre (par longueur de clé, puis octet par octet) :
        // `max_agents` remonte donc avant `max_active_listings`.
        //
        // La valeur rendue n'a pas changé — seul son ordre de clés, qui n'a jamais
        // été un contrat : `effectiveLimits()` rend une table d'association, et
        // l'ordre des clés d'un objet JSON n'est porteur d'aucun sens. Le test
        // affirmait donc une propriété du MOTEUR en croyant affirmer une propriété du
        // code.
        //
        // `ksort` plutôt que `assertEqualsCanonicalizing` : ce dernier compare avec
        // `==` et laisserait passer un `'5'` là où on attend `5` — or c'est
        // exactement le genre de glissement de type qu'un changement de driver
        // provoque. On garde la comparaison STRICTE.
        $this->assertSameIgnoringKeyOrder(
            ['max_active_listings' => 3, 'max_agents' => 5],
            $resolver->effectiveLimits($subscription),
        );
    }

    public function test_creating_listing_over_active_quota_returns_422(): void
    {
        $agency = Agency::factory()->create();
        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        $plan = $this->plan('free', ['limits' => ['max_active_listings' => 1]]);
        AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $plan->id,
            'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now(),
            'current_period_end' => now()->addMonth(),
        ]);
        Property::factory()->create([
            'agency_id' => $agency->id,
            'status' => PropertyStatus::Available,
        ]);

        $this->postJson('/api/properties', $this->propertyPayload())
            ->assertStatus(422)
            ->assertJsonPath('code', 'quota.listings_exceeded');
    }

    /** TCK-627 — la borne se juge aussi à la publication : un brouillon ne la contourne plus. */
    public function test_publier_un_brouillon_au_dela_du_quota_rend_422(): void
    {
        $agency = Agency::factory()->create();
        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        $this->abonnement($agency, 1);
        Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Available]);
        $brouillon = Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Draft]);

        $this->postJson("/api/properties/{$brouillon->id}/publish")
            ->assertStatus(422)
            ->assertJsonPath('code', 'quota.listings_exceeded');
        $this->assertSame(PropertyStatus::Draft, $brouillon->fresh()->status);
    }

    /** TCK-627 — republier une annonce déjà comptée ne la compte pas deux fois. */
    public function test_republier_une_annonce_deja_comptee_passe_a_la_limite(): void
    {
        $agency = Agency::factory()->create();
        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        $this->abonnement($agency, 1);
        $enLigne = Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Available]);

        $this->postJson("/api/properties/{$enLigne->id}/publish")->assertOk();
    }

    /** TCK-627 — `GET /api/me/quota` dit la limite et l'usage AVANT l'assistant. */
    public function test_me_quota_rend_limite_usage_et_possibilite(): void
    {
        $agency = Agency::factory()->create();
        $this->actingAsRole('agency_admin', ['agency' => $agency]);

        $this->getJson('/api/me/quota')
            ->assertOk()
            ->assertExactJson(['data' => ['limit' => null, 'used' => 0, 'can_create' => true, 'agents' => ['limit' => null, 'used' => 0]]]);

        $this->abonnement($agency, 2);
        Property::factory()->count(2)->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Available]);
        Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Draft]);

        $this->getJson('/api/me/quota')
            ->assertOk()
            ->assertExactJson(['data' => ['limit' => 2, 'used' => 2, 'can_create' => false, 'agents' => ['limit' => null, 'used' => 0]]]);
    }

    private function abonnement(Agency $agency, int $limite): void
    {
        AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $this->plan('free', ['limits' => ['max_active_listings' => $limite]])->id,
            'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now(),
            'current_period_end' => now()->addMonth(),
        ]);
    }

    public function test_expired_trial_transitions_to_active(): void
    {
        $agency = Agency::factory()->create();
        $plan = $this->plan('trial');
        $subscription = AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $plan->id,
            'status' => AgencySubscriptionStatus::Trialing,
            'trial_ends_at' => now()->subMinute(),
            'current_period_start' => now()->subDays(14),
            'current_period_end' => now()->addDays(16),
        ]);

        $processed = app(AgencySubscriptionService::class)->processTrialExpirations();

        $this->assertSame(1, $processed);
        $this->assertSame(AgencySubscriptionStatus::Active, $subscription->refresh()->status);
    }

    public function test_referenced_plan_delete_returns_409_and_plan_mutations_are_audited(): void
    {
        $actor = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();

        $planId = $this->postJson('/api/admin/plans', [
            'code' => 'starter',
            'label' => 'Starter',
            'monthly_price_xof' => 10000,
            'platform_fee_pct' => 2,
            'limits' => ['max_active_listings' => 10],
        ])->assertCreated()->json('data.id');

        AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $planId,
            'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now(),
            'current_period_end' => now()->addMonth(),
        ]);

        $this->deleteJson("/api/admin/plans/{$planId}")
            ->assertStatus(409)
            ->assertJsonPath('code', 'plan.in_use');

        $this->assertTrue(Activity::query()
            ->where('event', 'super_admin_plan_created')
            ->where('causer_id', $actor->id)
            ->exists());
    }

    /**
     * TCK-977 (P54.02) — `trial_days`, `is_active` et `sort_order` sont `NOT NULL` avec un défaut :
     * une clé omise prend le défaut, un `null` explicite rend 422 (il rendait 500, `SQLSTATE[23502]`).
     */
    #[DataProvider('clesNonNullablesDuForfait')]
    public function test_creer_un_forfait_refuse_un_null_sur_une_colonne_non_nullable(string $cle): void
    {
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/plans', array_merge($this->corpsDeForfait(), [$cle => null]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors($cle);

        $this->assertSame(0, Plan::query()->count());
    }

    /** @return array<string, array{string}> */
    public static function clesNonNullablesDuForfait(): array
    {
        return ['trial_days' => ['trial_days'], 'is_active' => ['is_active'], 'sort_order' => ['sort_order']];
    }

    public function test_creer_un_forfait_sans_ces_cles_prend_les_defauts(): void
    {
        $this->actingAsRole('super_admin');

        $id = $this->postJson('/api/admin/plans', $this->corpsDeForfait())->assertCreated()->json('data.id');

        $plan = Plan::query()->findOrFail($id);
        $this->assertSame(0, $plan->trial_days);
        $this->assertTrue($plan->is_active);
        $this->assertSame(0, $plan->sort_order);
    }

    /** @return array<string, mixed> */
    private function corpsDeForfait(): array
    {
        return [
            'code' => 'essentiel',
            'label' => 'Essentiel',
            'monthly_price_xof' => 15000,
            'platform_fee_pct' => 3,
        ];
    }

    /**
     * TCK-2114 (P214.02) — `limits` d'un `PATCH` de plan se fusionne clé par clé avec les bornes en
     * base (comme `settings`, TCK-593) ; une clé à `null` est retirée ; `limits: null` en entier
     * garde son sens (plus aucune borne).
     */
    public function test_un_patch_de_limits_partiel_garde_les_autres_bornes(): void
    {
        $this->actingAsRole('super_admin');
        $plan = $this->plan('pro', ['limits' => ['max_agents' => 3, 'max_active_listings' => 10, 'max_branches' => 2]]);

        $this->patchJson("/api/admin/plans/{$plan->id}", ['limits' => ['max_agents' => 5]])->assertOk();
        $this->assertEquals(
            ['max_agents' => 5, 'max_active_listings' => 10, 'max_branches' => 2],
            $plan->refresh()->limits,
        );

        $this->patchJson("/api/admin/plans/{$plan->id}", ['limits' => ['max_branches' => null]])->assertOk();
        $this->assertEquals(
            ['max_agents' => 5, 'max_active_listings' => 10],
            $plan->refresh()->limits,
        );

        $this->patchJson("/api/admin/plans/{$plan->id}", ['label' => 'Pro+'])->assertOk();
        $this->assertEquals(
            ['max_agents' => 5, 'max_active_listings' => 10],
            $plan->refresh()->limits,
        );

        $this->patchJson("/api/admin/plans/{$plan->id}", ['limits' => null])->assertOk();
        $this->assertNull($plan->refresh()->limits);
    }

    /**
     * TCK-3045 AC1 (audit 10, décision 2a) — créer, modifier, retirer un plan exige une preuve RÉCENTE du
     * second facteur (`ProtectedActions::STEP_UP`). Session à deux facteurs dont le step-up a expiré :
     * refus, base inchangée ; même compte avec une preuve fraîche : le geste passe.
     *
     * Ablation : retirer les trois lignes `PlanController` de `STEP_UP` rougit ce test.
     */
    public function test_les_gestes_sur_un_plan_exigent_une_preuve_recente_du_second_facteur(): void
    {
        $user = $this->actingAsRole('super_admin', [], 'web');
        $pro = $this->plan('pro', ['monthly_price_xof' => 50000]);
        $libre = $this->plan('libre');

        $this->getJson('/api/admin/plans')->assertOk();
        $this->patchJson("/api/admin/plans/{$pro->id}", ['monthly_price_xof' => 1])
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required');
        $this->postJson('/api/admin/plans', $this->corpsDeForfait())
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required');
        $this->deleteJson("/api/admin/plans/{$libre->id}")
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required');

        $this->assertSame('50000.00', $pro->refresh()->monthly_price_xof);
        $this->assertSame(['libre', 'pro'], Plan::query()->orderBy('code')->pluck('code')->all());

        $this->actingWithStepUp($user);
        $this->patchJson("/api/admin/plans/{$pro->id}", ['monthly_price_xof' => 1])->assertOk();
        $this->postJson('/api/admin/plans', $this->corpsDeForfait())->assertCreated();
        $this->deleteJson("/api/admin/plans/{$libre->id}")->assertOk();
        $this->assertSame('1.00', $pro->refresh()->monthly_price_xof);
    }

    /** TCK-3045 AC2 (décision 8a) — le code d'un plan est figé : un `PATCH` qui le porte rend 422. */
    public function test_le_code_d_un_plan_ne_se_modifie_plus(): void
    {
        $this->actingAsRole('super_admin');
        $pro = $this->plan('pro');

        $this->patchJson("/api/admin/plans/{$pro->id}", ['code' => 'x', 'label' => 'Pro+'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code');

        $pro->refresh();
        $this->assertSame('pro', $pro->code);
        $this->assertSame('Pro', $pro->label);
    }

    /**
     * TCK-3045 AC3 — l'impact d'une modification : abonnements non terminés du plan, en essai, à commission
     * négociée, et le revenu mensuel — égal, plan par plan sommé, au MRR du rapport au même instant.
     * Lu avec les `fields[plans]` que la console envoie.
     */
    public function test_la_liste_des_plans_dit_combien_d_agences_une_modification_touche(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 10:00:00'));
        $this->actingAsRole('super_admin');
        $pro = $this->plan('pro', ['monthly_price_xof' => 50000, 'platform_fee_pct' => 5]);
        $gratuit = $this->plan('gratuit', ['sort_order' => 1]);

        $this->abonnementA($pro, AgencySubscriptionStatus::Active);
        $this->abonnementA($pro, AgencySubscriptionStatus::Active, ['platform_fee_pct_override' => 2.5]);
        $this->abonnementA($pro, AgencySubscriptionStatus::Trialing, ['trial_ends_at' => now()->addDays(10)]);
        $this->abonnementA($pro, AgencySubscriptionStatus::Ended, ['ended_at' => now()->subDay(), 'platform_fee_pct_override' => 1]);
        $this->abonnementA($gratuit, AgencySubscriptionStatus::Active);
        $this->abonnementA($gratuit, AgencySubscriptionStatus::Active);

        $plans = collect($this->getJson('/api/admin/plans?fields[plans]=id,code,label,description,monthly_price_xof,platform_fee_pct,trial_days,limits,is_active,sort_order,created_at,updated_at')
            ->assertOk()
            ->json('data'))->keyBy('code');

        $this->assertSame(3, $plans['pro']['agencies_count']);
        $this->assertSame(1, $plans['pro']['trialing_count']);
        $this->assertSame(0, $plans['pro']['past_due_count']);
        $this->assertSame(1, $plans['pro']['fee_override_count']);
        $this->assertSame('100000.00', $plans['pro']['monthly_revenue']);
        $this->assertSame(2, $plans['gratuit']['agencies_count']);
        $this->assertSame('0.00', $plans['gratuit']['monthly_revenue']);

        $mrr = app(PlatformReportingService::class)->subscriptionRevenueAt(now())['mrr'];
        $this->assertSame($mrr, round($plans->sum(fn (array $p) => (float) $p['monthly_revenue']), 2));
    }

    /**
     * TCK-3045 — le revenu d'un plan suit LA règle du MRR (une seule fonction) : l'impayé y reste, l'essai
     * au point et la période pas encore commencée n'y sont pas. Un « somme des `active` » écrit à part
     * rendrait 150 000 ici, et 100 000 sans l'impayé.
     */
    public function test_le_revenu_d_un_plan_suit_la_regle_du_mrr_du_rapport(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-03 10:00:00'));
        $this->actingAsRole('super_admin');
        $pro = $this->plan('pro', ['monthly_price_xof' => 50000]);

        $this->abonnementA($pro, AgencySubscriptionStatus::Active);
        $this->abonnementA($pro, AgencySubscriptionStatus::PastDue);
        $this->abonnementA($pro, AgencySubscriptionStatus::Active, ['trial_ends_at' => now()->addDays(3)]);
        $this->abonnementA($pro, AgencySubscriptionStatus::Active, ['current_period_start' => now()->addDay()]);

        $ligne = $this->getJson('/api/admin/plans')->assertOk()->json('data.0');

        $this->assertSame(4, $ligne['agencies_count']);
        $this->assertSame(1, $ligne['past_due_count']);
        $this->assertSame('100000.00', $ligne['monthly_revenue']);
        $this->assertSame(100000.0, app(PlatformReportingService::class)->subscriptionRevenueAt(now())['mrr']);
    }

    /** TCK-3045 — créer et modifier rendent le plan avec son impact ; inclus dans un abonnement, il ne le porte pas. */
    public function test_l_impact_est_rendu_par_les_gestes_du_plan_et_pas_par_l_abonnement_qui_l_inclut(): void
    {
        $this->actingAsRole('super_admin');
        $pro = $this->plan('pro', ['monthly_price_xof' => 50000]);
        $abonnement = $this->abonnementA($pro, AgencySubscriptionStatus::Active);

        $this->patchJson("/api/admin/plans/{$pro->id}", ['label' => 'Pro+'])
            ->assertOk()
            ->assertJsonPath('data.agencies_count', 1)
            ->assertJsonPath('data.monthly_revenue', '50000.00');
        $this->postJson('/api/admin/plans', $this->corpsDeForfait())
            ->assertCreated()
            ->assertJsonPath('data.agencies_count', 0)
            ->assertJsonPath('data.monthly_revenue', '0.00');

        $this->getJson("/api/admin/agencies/{$abonnement->agency_id}/subscription")
            ->assertOk()
            ->assertJsonPath('data.plan.code', 'pro')
            ->assertJsonMissingPath('data.plan.agencies_count')
            ->assertJsonMissingPath('data.plan.monthly_revenue');
    }

    /** TCK-3045 AC4 — la liste transverse : qui paie quoi, filtrée par statut, comptée par statut. */
    public function test_la_liste_des_abonnements_filtre_les_impayes_et_nomme_l_agence(): void
    {
        $this->actingAsRole('super_admin');
        $pro = $this->plan('pro', ['monthly_price_xof' => 50000, 'platform_fee_pct' => 5]);
        $gratuit = $this->plan('gratuit');

        $impaye = $this->abonnementA($pro, AgencySubscriptionStatus::PastDue, ['platform_fee_pct_override' => 2.5], 'Keur Immo');
        $this->abonnementA($pro, AgencySubscriptionStatus::Active);
        $this->abonnementA($gratuit, AgencySubscriptionStatus::Trialing);
        $this->abonnementA($gratuit, AgencySubscriptionStatus::Suspended);
        $this->abonnementA($pro, AgencySubscriptionStatus::Ended, ['ended_at' => now()->subDay()]);

        $this->getJson('/api/admin/subscriptions?filter[status]=past_due')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $impaye->id)
            ->assertJsonPath('data.0.agency.name', 'Keur Immo')
            ->assertJsonPath('data.0.plan.code', 'pro')
            ->assertJsonPath('data.0.status', 'past_due')
            ->assertJsonPath('data.0.monthly_amount', '50000.00')
            ->assertJsonPath('data.0.currency', 'XOF')
            ->assertJsonPath('data.0.fee_pct_effective', 2.5)
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.per_page', 25)
            ->assertJsonPath('meta.counts', ['trialing' => 1, 'active' => 1, 'past_due' => 1, 'suspended' => 1]);

        $this->getJson("/api/admin/subscriptions?filter[plan_id]={$gratuit->id}&sort=status")
            ->assertOk()
            ->assertJsonPath('data.*.status', ['suspended', 'trialing'])
            ->assertJsonPath('meta.counts', ['trialing' => 1, 'active' => 0, 'past_due' => 0, 'suspended' => 1]);
    }

    /** TCK-3045 — la recherche par nom d'agence replie la casse hors ASCII (`CaseInsensitive`), et `%` est littéral. */
    public function test_la_liste_des_abonnements_cherche_par_nom_d_agence(): void
    {
        $this->actingAsRole('super_admin');
        $pro = $this->plan('pro');
        $elan = $this->abonnementA($pro, AgencySubscriptionStatus::Active, [], 'ÉLAN Immobilier');
        $this->abonnementA($pro, AgencySubscriptionStatus::Active, [], 'Dakar Habitat');

        $this->getJson('/api/admin/subscriptions?filter[search]=élan')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$elan->id]);
        $this->getJson('/api/admin/subscriptions?filter[search]=%25')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/subscriptions?sort=-agency')
            ->assertOk()
            ->assertJsonPath('data.*.agency.name', ['ÉLAN Immobilier', 'Dakar Habitat']);
    }

    /** TCK-3045 AC4 — un tri ou un filtre hors liste blanche est refusé avant tout accès au modèle. */
    public function test_la_liste_des_abonnements_refuse_un_tri_ou_un_filtre_hors_liste(): void
    {
        $this->actingAsRole('super_admin');

        $this->getJson('/api/admin/subscriptions?sort=unguard')->assertUnprocessable()->assertJsonValidationErrors('sort');
        $this->getJson('/api/admin/subscriptions?filter[unguard]=1')->assertUnprocessable()->assertJsonValidationErrors('filter');
        $this->getJson('/api/admin/subscriptions?filter[status]=ended')->assertUnprocessable()->assertJsonValidationErrors('filter.status');
    }

    /** TCK-3045 — l'abonnement d'une agence supprimée reste lisible (nom compris), sans 500. */
    public function test_la_liste_des_abonnements_lit_l_agence_supprimee(): void
    {
        $this->actingAsRole('super_admin');
        $abonnement = $this->abonnementA($this->plan('pro'), AgencySubscriptionStatus::Active, [], 'Ancienne Agence');
        Agency::query()->findOrFail($abonnement->agency_id)->delete();

        $this->getJson('/api/admin/subscriptions')
            ->assertOk()
            ->assertJsonPath('data.0.agency.name', 'Ancienne Agence');
    }

    /** TCK-3045 AC5 — `viewer` et `support` n'entrent ni dans la liste des abonnements ni dans les plans. */
    public function test_viewer_et_support_n_entrent_ni_dans_les_abonnements_ni_dans_les_plans(): void
    {
        $pro = $this->plan('pro');

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);

            foreach ([
                $this->getJson('/api/admin/subscriptions'),
                $this->getJson('/api/admin/plans'),
                $this->postJson('/api/admin/plans', $this->corpsDeForfait()),
                $this->patchJson("/api/admin/plans/{$pro->id}", ['label' => 'X']),
                $this->deleteJson("/api/admin/plans/{$pro->id}"),
            ] as $reponse) {
                $reponse->assertForbidden()->assertJsonPath('code', 'auth.super_admin_required');
            }
        }

        $this->assertSame('Pro', $pro->refresh()->label);
    }

    /** @param  array<string, mixed>  $attributs */
    private function abonnementA(Plan $plan, AgencySubscriptionStatus $statut, array $attributs = [], ?string $agence = null): AgencySubscription
    {
        return AgencySubscription::query()->create(array_merge([
            'agency_id' => Agency::factory()->create($agence !== null ? ['name' => $agence] : [])->id,
            'plan_id' => $plan->id,
            'status' => $statut,
            'current_period_start' => now()->subDays(5),
            'current_period_end' => now()->addDays(25),
        ], $attributs));
    }

    private function plan(string $code, array $overrides = []): Plan
    {
        return Plan::query()->create(array_merge([
            'code' => $code,
            'label' => ucfirst($code),
            'monthly_price_xof' => 0,
            'platform_fee_pct' => 0,
            'trial_days' => 0,
            'limits' => [],
            'is_active' => true,
            'sort_order' => 10,
        ], $overrides));
    }

    private function propertyPayload(): array
    {
        return [
            'title' => 'Appartement Plateau',
            'type' => PropertyType::Apartment->value,
            'contract_type' => ContractType::Rent->value,
            'status' => PropertyStatus::Available->value,
            'price' => 250000,
        ];
    }

    /** TCK-2743 (lot 3) — la fin d'essai, reçue avec décalage : l'instant désigné. */
    public function test_trial_ends_at_recu_avec_decalage_est_l_instant_designe(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();

        $this->postJson("/api/admin/agencies/{$agency->id}/subscription", [
            'plan_id' => $this->plan('pro')->id,
            'trial_ends_at' => '2030-11-20T11:00:00+01:00',
        ])->assertCreated();

        $this->assertSame('2030-11-20 10:00:00', AgencySubscription::query()->where('agency_id', $agency->id)->sole()->getRawOriginal('trial_ends_at'));
    }
}
