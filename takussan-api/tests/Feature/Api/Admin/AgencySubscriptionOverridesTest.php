<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Plan;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-2222 (P214.01, décision du porteur du 2026-10-24) — « Modifier les dérogations » est un
 * geste séparé du changement de plan : il modifie sur place l'abonnement ouvert (commission et
 * trois quotas), sans le clore, période et essai gardés. Avant lui, le seul geste était
 * « Assigner », qui clôt l'abonnement et en ouvre un neuf : changer le seul quota de biens
 * effaçait la commission négociée, les autres quotas dérogés et l'essai en cours.
 */
class AgencySubscriptionOverridesTest extends TestCase
{
    use RefreshDatabase;

    public function test_modifier_un_quota_garde_la_commission_les_autres_quotas_l_essai_et_la_periode(): void
    {
        $actor = $this->actingAsRole('super_admin');
        [$agency, $subscription] = $this->abonnementDeroge();
        $periodStart = $subscription->current_period_start->toIso8601String();
        $trialEndsAt = $subscription->trial_ends_at->toIso8601String();

        $this->patchJson("/api/admin/agencies/{$agency->id}/subscription/overrides", [
            'limits' => ['max_active_listings' => 150],
        ])
            ->assertOk()
            ->assertJsonPath('data.id', $subscription->id)
            ->assertJsonPath('data.status', AgencySubscriptionStatus::Trialing->value)
            ->assertJsonPath('data.effective_platform_fee_pct', 1)
            ->assertJsonPath('data.effective_limits.max_agents', 20)
            ->assertJsonPath('data.effective_limits.max_active_listings', 150);

        $subscription->refresh();
        $this->assertNull($subscription->ended_at);
        $this->assertSame(AgencySubscriptionStatus::Trialing, $subscription->status);
        $this->assertSame($trialEndsAt, $subscription->trial_ends_at->toIso8601String());
        $this->assertSame($periodStart, $subscription->current_period_start->toIso8601String());
        $this->assertEquals(1.0, (float) $subscription->platform_fee_pct_override);
        $this->assertEquals(['max_agents' => 20, 'max_active_listings' => 150], $subscription->limits_override);
        $this->assertSame(1, AgencySubscription::query()->where('agency_id', $agency->id)->count());

        $this->assertTrue(Activity::query()
            ->where('event', 'super_admin_subscription_overrides_updated')
            ->where('causer_id', $actor->id)
            ->where('subject_id', $subscription->id)
            ->exists());
    }

    public function test_une_valeur_a_null_retire_la_derogation_et_rend_la_valeur_du_plan(): void
    {
        $this->actingAsRole('super_admin');
        [$agency, $subscription] = $this->abonnementDeroge();

        $this->patchJson("/api/admin/agencies/{$agency->id}/subscription/overrides", [
            'platform_fee_pct' => null,
            'limits' => ['max_agents' => null, 'max_branches' => 4],
        ])
            ->assertOk()
            ->assertJsonPath('data.platform_fee_pct_override', null)
            ->assertJsonPath('data.effective_platform_fee_pct', 3)
            ->assertJsonPath('data.effective_limits.max_agents', 15)
            ->assertJsonPath('data.effective_limits.max_branches', 4);

        $this->assertEquals(['max_branches' => 4], $subscription->refresh()->limits_override);

        $this->patchJson("/api/admin/agencies/{$agency->id}/subscription/overrides", [
            'limits' => ['max_branches' => null],
        ])->assertOk();

        $this->assertNull($subscription->refresh()->limits_override);
    }

    public function test_sans_abonnement_ouvert_rend_404_et_n_ecrit_rien(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();

        $this->patchJson("/api/admin/agencies/{$agency->id}/subscription/overrides", [
            'platform_fee_pct' => 1,
        ])->assertNotFound();

        $this->assertSame(0, AgencySubscription::query()->count());
    }

    public function test_une_commission_hors_bornes_est_refusee(): void
    {
        $this->actingAsRole('super_admin');
        [$agency, $subscription] = $this->abonnementDeroge();

        $this->patchJson("/api/admin/agencies/{$agency->id}/subscription/overrides", [
            'platform_fee_pct' => 101,
            'limits' => ['max_agents' => -1],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['platform_fee_pct', 'limits.max_agents']);

        $this->patchJson("/api/admin/agencies/{$agency->id}/subscription/overrides", [
            'limits' => ['max_properties_ever' => 3],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['limits']);

        $this->assertEquals(1.0, (float) $subscription->refresh()->platform_fee_pct_override);
        $this->assertEquals(['max_agents' => 20], $subscription->limits_override);
    }

    /** TCK-3080 (AC6) — clore un abonnement est motivé : sans `reason`, 422 ; avec, l'activité le porte. */
    public function test_clore_un_abonnement_exige_un_motif_journalise(): void
    {
        $actor = $this->actingAsRole('super_admin');
        [$agency, $subscription] = $this->abonnementDeroge();

        $this->postJson("/api/admin/agencies/{$agency->id}/subscription/cancel")->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->postJson("/api/admin/agencies/{$agency->id}/subscription/cancel", ['reason' => 'abc'])->assertStatus(422);
        $this->assertNull($subscription->fresh()->ended_at);

        $this->postJson("/api/admin/agencies/{$agency->id}/subscription/cancel", ['reason' => 'Agence fermée à sa demande.'])
            ->assertOk()
            ->assertJsonPath('data.status', AgencySubscriptionStatus::Ended->value);

        $activite = Activity::query()->where('event', 'super_admin_subscription_cancelled')->where('causer_id', $actor->id)->sole();
        $this->assertSame('Agence fermée à sa demande.', $activite->properties['reason']);
    }

    /**
     * TCK-3080 (AC6) — l'aperçu d'un changement de plan dit ce que `assign()` ferait (mêmes fonctions de quota),
     * dont les dépassements, et n'écrit rien : 52 biens publiés pour un plan à 40 → 12 au-delà.
     */
    public function test_l_apercu_d_un_plan_dit_les_depassements_sans_rien_ecrire(): void
    {
        $this->actingAsRole('super_admin');
        [$agency, $subscription] = $this->abonnementDeroge();
        $cible = Plan::query()->create([
            'code' => 'mini', 'label' => 'Mini', 'monthly_price_xof' => 15000, 'platform_fee_pct' => 4, 'trial_days' => 0,
            'limits' => ['max_agents' => 50, 'max_active_listings' => 40, 'max_branches' => 1], 'is_active' => true, 'sort_order' => 5,
        ]);
        Property::factory()->count(52)->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Published]);
        $lignes = AgencySubscription::query()->count();

        $this->getJson("/api/admin/agencies/{$agency->id}/subscription/preview?plan_id={$cible->id}")
            ->assertOk()
            ->assertJsonPath('data.over_quota.properties', 12)
            ->assertJsonPath('data.over_quota.agents', 0)
            ->assertJsonPath('data.to.plan.code', 'mini')
            ->assertJsonPath('data.to.monthly_amount', '15000.00')
            ->assertJsonPath('data.to.fee_pct', '4.00')
            ->assertJsonPath('data.to.limits.max_active_listings', 40)
            // Le plan courant avec ses dérogations (commission 1 %, 20 agents).
            ->assertJsonPath('data.from.plan.code', 'pro')
            ->assertJsonPath('data.from.fee_pct', '1.00')
            ->assertJsonPath('data.from.limits.max_agents', 20);

        $this->assertSame($lignes, AgencySubscription::query()->count());
        $this->assertNull($subscription->fresh()->ended_at);

        $this->getJson("/api/admin/agencies/{$agency->id}/subscription/preview")->assertStatus(422);
    }

    /** @return array{Agency, AgencySubscription} */
    private function abonnementDeroge(): array
    {
        $agency = Agency::factory()->create();
        $plan = Plan::query()->create([
            'code' => 'pro',
            'label' => 'Pro',
            'monthly_price_xof' => 0,
            'platform_fee_pct' => 3,
            'trial_days' => 0,
            'limits' => ['max_agents' => 15, 'max_active_listings' => 50, 'max_branches' => 2],
            'is_active' => true,
            'sort_order' => 10,
        ]);
        $subscription = AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $plan->id,
            'status' => AgencySubscriptionStatus::Trialing,
            'trial_ends_at' => now()->addDays(10)->startOfSecond(),
            'current_period_start' => now()->subDays(3)->startOfSecond(),
            'current_period_end' => now()->addDays(27)->startOfSecond(),
            'platform_fee_pct_override' => 1,
            'limits_override' => ['max_agents' => 20],
        ]);

        return [$agency, $subscription];
    }
}
