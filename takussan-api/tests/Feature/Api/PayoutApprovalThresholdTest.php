<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Payout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\RoleDelegation;
use App\Models\ServiceProviderBill;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Membership\TeamMemberSuspensionService;
use App\Services\Payout\PayoutApprovalRule;
use App\Services\Payout\PayoutApprovers;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-594 (AC8) — le seuil des quatre yeux : il ne s'active qu'avec deux personnes pour le tenir,
 * se règle par un détenteur de `payouts.approve`, et chaque changement laisse une trace.
 */
class PayoutApprovalThresholdTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_ac8_a_single_approver_cannot_enable_the_threshold(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        // Un second admin à qui on a retiré la capacité ne compte pas.
        $this->adminWithout($agency, Capability::PayoutsApprove);
        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000, 'name' => 'Renommée'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'payout.threshold_needs_two_approvers');

        $this->assertNull($agency->fresh()->payout_approval_threshold);
        $this->assertNotSame('Renommée', $agency->fresh()->name);
    }

    public function test_ac8_two_approvers_enable_it_and_each_change_is_traced(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $second = $this->agencyAdmin($agency);
        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])
            ->assertOk()
            ->assertJsonPath('data.payout_approval_threshold', 100000);
        // VERIF-594 M-2 — relever ou couper le seuil attend un second détenteur.
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 250_000])->assertStatus(202);
        $this->confirmedBy($second, $agency->id, 250_000);
        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);
        $this->confirmedBy($second, $agency->id, null);
        // Inchangé : pas de trace.
        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertOk();

        $this->assertNull($agency->fresh()->payout_approval_threshold);
        $trace = Activity::query()
            ->where('description', 'agency_payout_threshold_changed')
            ->where('subject_id', $agency->id)
            ->orderBy('id')
            ->get()
            ->map(fn (Activity $a): array => [$a->properties['old'], $a->properties['new'], $a->causer_id, $a->properties['requested_by'] ?? null]);

        $this->assertEquals([
            [null, 100000.0, $admin->id, null],
            [100000.0, 250000.0, $second->id, $admin->id],
            [250000.0, null, $second->id, $admin->id],
        ], $trace->all());
    }

    /** VERIF-594 passe 2, N-5 — la confirmation porte la valeur confirmée. */
    private function confirmedBy(User $approver, int $agencyId, ?int $expected): void
    {
        Sanctum::actingAs($approver);
        $this->postJson("/api/agencies/{$agencyId}/payout-threshold/confirm", ['expected_threshold' => $expected])->assertOk();
    }

    public function test_ac8_a_member_without_payouts_approve_neither_sets_nor_clears_it(): void
    {
        $agency = $this->moneyAgency();
        $this->agencyAdmin($agency);
        $this->agencyAdmin($agency);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        Sanctum::actingAs($this->adminWithout($agency, Capability::PayoutsApprove));

        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 500_000])->assertForbidden();
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertForbidden();

        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);
        $this->assertSame(0, Activity::query()->where('description', 'agency_payout_threshold_changed')->count());
    }

    /**
     * P275.05 (TCK-3331 ; ADR-0039 § 4, amendement du 2026-12-23) — la demande de relâchement tombe avec son
     * demandeur : le dernier approbateur ne la confirme plus seul.
     *
     * @param  ?string  $depart  ce qui arrive au demandeur avant la confirmation ; `null` : rien
     */
    #[DataProvider('departsDuDemandeur')]
    public function test_a_relaxation_falls_with_its_requester(?string $depart): void
    {
        $agency = $this->moneyAgency();
        $a = $this->agencyAdmin($agency);
        $b = $this->agencyAdmin($agency);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        Sanctum::actingAs($a);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);

        match ($depart) {
            'suspendu' => app(TeamMemberSuspensionService::class)->suspend($agency, $a, $b),
            'retiré' => app(AgencyMemberRemovalService::class)->remove($agency, $a, $b, leaveUnassigned: true),
            'privé de payouts.approve' => AgencyAdminProfile::query()->where('user_id', $a->id)->update([
                'agency_role_id' => $this->adminWithout($agency, Capability::PayoutsApprove)->agencyAdminProfiles()->value('agency_role_id'),
            ]),
            // P293.01 (TCK-3449) — le blocage de la plateforme ne touche pas aux profils.
            'bloqué' => $this->bloquerParLaConsole($a),
            null => null,
        };

        Sanctum::actingAs($b);
        $confirmation = $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => null]);

        if ($depart === null) {
            $confirmation->assertOk();
            $this->assertNull($agency->fresh()->payout_approval_threshold);

            return;
        }
        $confirmation->assertStatus(422)->assertJsonPath('code', 'payout.threshold_request_expired');
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);
        $this->assertNull($agency->fresh()->pending_payout_threshold_requested_at, 'la demande est effacée');
        $this->assertSame(1, Activity::query()->where('description', 'agency_payout_threshold_relax_expired')->where('subject_id', $agency->id)->count());
    }

    /** @return array<string, array{0: ?string}> */
    public static function departsDuDemandeur(): array
    {
        return ['toujours là' => [null], 'suspendu' => ['suspendu'], 'retiré' => ['retiré'], 'bloqué' => ['bloqué'], 'privé de payouts.approve' => ['privé de payouts.approve']];
    }

    /**
     * P293.01 (TCK-3449 ; ADR-0039 § 4) — un compte bloqué par la plateforme n'ouvre plus de session : il ne
     * tient pas le seuil. Un compte `inactive` en ouvre une : il compte.
     */
    public function test_a_blocked_account_is_not_counted_as_an_approver(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $second = $this->agencyAdmin($agency);
        $this->bloquerParLaConsole($second);

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])
            ->assertStatus(422)->assertJsonPath('code', 'payout.threshold_needs_two_approvers');
        $this->assertNull($agency->fresh()->payout_approval_threshold);
        $this->assertSame([$admin->id], app(PayoutApprovers::class)->holders($agency)->pluck('id')->all());

        $second->forceFill(['status' => UserStatus::Inactive])->save();
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])->assertOk();
    }

    private function bloquerParLaConsole(User $compte): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->postJson("/api/admin/users/{$compte->id}/block", ['reason' => 'Fraude signalée, dossier 2026-114.'])->assertOk();
    }

    /** P293.02 (TCK-3451) — sous un seuil actif, la fiche de l'agence dit qu'il n'y a plus deux approbateurs. */
    public function test_the_agency_sheet_says_when_the_threshold_lacks_a_second_approver(): void
    {
        $agency = $this->moneyAgency(['payout_approval_threshold' => 100_000]);
        $admin = $this->agencyAdmin($agency);
        $second = $this->agencyAdmin($agency);
        Sanctum::actingAs($admin);
        $manque = fn (): mixed => $this->getJson("/api/agencies/{$agency->id}")->assertOk()->json('data.payout_approver_missing');

        $this->assertFalse($manque());
        AgencyAdminProfile::query()->where('user_id', $second->id)->delete();
        $this->assertTrue($manque());

        // Sans seuil, un seul approbateur suffit ; en liste, le constat ne se calcule pas.
        $this->assertArrayNotHasKey('payout_approver_missing', $this->getJson('/api/agencies')->assertOk()->json('data.0'));
        $agency->forceFill(['payout_approval_threshold' => null])->save();
        $this->assertFalse($manque());

        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        Sanctum::actingAs($this->agentWithout($agency, Capability::PayoutsCreate));
        $this->assertArrayNotHasKey('payout_approver_missing', $this->getJson("/api/agencies/{$agency->id}")->assertOk()->json('data'));
    }

    public function test_the_threshold_is_not_mass_assignable(): void
    {
        $agency = $this->moneyAgency();
        $agency->fill(['payout_approval_threshold' => 1])->save();

        $this->assertNull($agency->fresh()->payout_approval_threshold);
    }

    /**
     * P273.02 (TCK-3343 ; ADR-0039 § 4, amendement du 2026-12-23) — approuver exige aussi `payouts.create`
     * (`PayoutPolicy::approve`) : qui ne l'a pas ne compte pas parmi les deux détenteurs du seuil.
     */
    public function test_a_member_who_cannot_really_approve_is_not_counted_as_an_approver(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $approveOnly = $this->adminWithout($agency, Capability::PayoutsCreate);

        $this->assertSame([$admin->id], app(PayoutApprovers::class)->holders($agency)->pluck('id')->all());

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])
            ->assertStatus(422)->assertJsonPath('code', 'payout.threshold_needs_two_approvers');

        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        foreach ([$admin, $approveOnly] as $actor) {
            Sanctum::actingAs($actor);
            $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])
                ->assertForbidden()->assertJsonPath('code', 'payout.threshold_needs_second_approver');
        }
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);

        // Témoin : avec un second approbateur entier, la demande part.
        $this->agencyAdmin($agency);
        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);
    }

    /** P273.02 — les deux personnes du relâchement sont deux approbateurs : il n'en demande ni n'en confirme un. */
    public function test_a_member_who_cannot_really_approve_neither_requests_nor_confirms_a_relaxation(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $second = $this->agencyAdmin($agency);
        $approveOnly = $this->adminWithout($agency, Capability::PayoutsCreate);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();

        Sanctum::actingAs($approveOnly);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])
            ->assertForbidden()->assertJsonPath('code', 'http.forbidden');

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);
        Sanctum::actingAs($approveOnly);
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => null])
            ->assertForbidden()->assertJsonPath('code', 'http.forbidden');
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);

        $this->confirmedBy($second, $agency->id, null);
        $this->assertNull($agency->fresh()->payout_approval_threshold);
    }

    /**
     * TCK-3236 (P268.05) — un seuil en francs ne se compare pas à des euros : toute sortie dans une autre
     * devise que celle de l'agence attend une approbation, et le cumul ne compte que celle de l'agence.
     */
    public function test_a_deposit_refund_in_another_currency_waits_under_an_xof_threshold(): void
    {
        [$agency, $lease] = $this->terminatedLease('EUR');
        $agency->forceFill(['payout_approval_threshold' => 500_000])->save();

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 3_000])->assertCreated();

        $payout = Payout::query()->where('lease_id', $lease->id)->sole();
        $this->assertSame('EUR', $payout->currency->value);
        $this->assertSame(PayoutStatus::AwaitingApproval, $payout->status);
    }

    public function test_a_provider_bill_in_another_currency_waits_under_an_xof_threshold(): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 500_000])->save();
        $this->actingWithStepUp($this->agencyAdmin($agency));

        $this->postJson('/api/service-provider-bills/'.$this->bill($agency, 'EUR', 250)->id.'/pay')->assertCreated()
            ->assertJsonPath('data.currency', 'EUR')
            ->assertJsonPath('data.status', 'awaiting_approval');
        // Dans la devise de l'agence, sous le seuil : rien n'attend.
        $this->postJson('/api/service-provider-bills/'.$this->bill($agency, 'XOF', 250)->id.'/pay')->assertCreated()
            ->assertJsonPath('data.status', 'pending');
    }

    public function test_without_a_threshold_another_currency_does_not_wait(): void
    {
        [, $lease] = $this->terminatedLease('EUR');

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 3_000])->assertCreated();

        $this->assertSame(PayoutStatus::Pending, Payout::query()->where('lease_id', $lease->id)->sole()->status);
    }

    public function test_the_running_total_ignores_another_currency(): void
    {
        [$agency, $lease] = $this->terminatedLease('EUR');
        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 3_000])->assertCreated();
        $rule = app(PayoutApprovalRule::class);

        $this->assertSame(0.0, $rule->unapprovedRecentNet($agency, PayeeRole::Tenant, (int) $lease->tenant_id));

        Payout::query()->where('lease_id', $lease->id)->update(['currency' => 'XOF']);
        $this->assertSame(3_000.0, $rule->unapprovedRecentNet($agency, PayeeRole::Tenant, (int) $lease->tenant_id));
    }

    /** @return array{0: Agency, 1: Lease} un bail terminé, sa caution de 3 000 encaissée */
    private function terminatedLease(string $currency): array
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $lease = Lease::factory()->withCollectedDeposit()->create([
            'agency_id' => $agency->id,
            'landlord_id' => $this->landlordOf($agency)->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $agency->id])->id,
            'status' => LeaseStatus::Terminated,
            'deposit_amount' => 3_000,
            'currency' => $currency,
        ]);
        $this->actingWithStepUp($admin);

        return [$agency, $lease];
    }

    private function bill(Agency $agency, string $currency, float $amount): ServiceProviderBill
    {
        $provider = User::factory()->create();
        $property = Property::factory()->create(['agency_id' => $agency->id]);

        return ServiceProviderBill::query()->create([
            'maintenance_request_id' => MaintenanceRequest::factory()->create([
                'property_id' => $property->id, 'assigned_to' => $provider->id, 'status' => MaintenanceStatus::Completed,
            ])->id,
            'agency_id' => $agency->id,
            'property_id' => $property->id,
            'provider_id' => $provider->id,
            'reference_number' => 'FP-'.$currency,
            'amount' => $amount,
            'currency' => $currency,
            'status' => 'validated',
            'validated_at' => now(),
        ]);
    }

    /**
     * TCK-3469 (P293.04 ; ADR-0039 § 4, amendement du 2026-12-24) — une délégation finit : elle ne compte pas pour
     * activer le seuil, qui dure. Elle compte toujours pour approuver, et un seuil déjà actif s'abaisse avec elle.
     */
    public function test_a_delegate_does_not_count_to_enable_the_threshold_but_still_approves(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $delegate = $this->agentWithout($agency, Capability::PayoutsCreate);
        RoleDelegation::factory()->forRole('agency_admin')->create([
            'user_id' => $delegate->id, 'delegator_id' => $admin->id, 'agency_id' => $agency->id, 'ends_at' => now()->addDays(2),
        ]);
        $this->assertCount(2, app(PayoutApprovers::class)->holders($agency));
        Sanctum::actingAs($admin);
        $enable = fn (int $amount) => $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => $amount]);

        $enable(100_000)->assertStatus(422)->assertJsonPath('code', 'payout.threshold_needs_two_approvers');
        $this->assertNull($agency->fresh()->payout_approval_threshold);

        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $enable(100_000)->assertOk();
        $enable(90_000)->assertOk();

        $payout = Payout::factory()->create([
            'agency_id' => $agency->id, 'issued_by_id' => $admin->id, 'landlord_id' => $this->landlordOf($agency)->id,
            'status' => PayoutStatus::AwaitingApproval, 'net_amount' => 900_000, 'currency' => 'XOF',
        ]);
        $this->actingWithStepUp($delegate);
        $this->postJson("/api/payouts/{$payout->id}/approve")->assertOk();

        // Un second administrateur permanent : l'activation passe.
        $agency->forceFill(['payout_approval_threshold' => null])->save();
        $this->agencyAdmin($agency);
        Sanctum::actingAs($admin);
        $enable(100_000)->assertOk();
    }
}
