<?php

namespace Tests\Feature\Api\Admin;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Enums\UserStatus;
use App\Models\PlatformPayout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\EncaissementsPlateforme;
use Tests\Support\EnvoisParCode;
use Tests\TestCase;

/**
 * TCK-594 (AC9) — les quatre yeux de la chaîne plateforme : SA1 clôture, SA2 approuve, SA1 paie.
 * Avant : un seul super-admin passait les trois gestes.
 */
class PlatformPayoutSegregationTest extends TestCase
{
    use EncaissementsPlateforme;
    use EnvoisParCode;
    use RefreshDatabase;

    private function encaisse(Agency $agency): void
    {
        $booking = Booking::factory()->create([
            'property_id' => Property::factory()->create(['agency_id' => $agency->id])->id,
            'agency_id' => $agency->id,
        ]);
        // TCK-733 — soldé par l'intégration de la plateforme : seul ce qu'elle encaisse se reverse.
        $this->soldeParLaPlateforme(BookingPayment::factory()->create([
            'booking_id' => $booking->id, 'amount' => 100_000,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-15 10:00:00',
        ]));
    }

    private function closeOne(Agency $agency): PlatformPayout
    {
        $this->encaisse($agency);

        $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-09-30',
        ])->assertCreated();

        return PlatformPayout::query()->where('agency_id', $agency->id)->firstOrFail();
    }

    public function test_ac9_close_approve_and_pay_are_held_by_two_super_admins_alternately(): void
    {
        $sa2 = $this->actingAsRole('super_admin');
        $sa1 = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);

        $payout = $this->closeOne($agency);
        $this->assertSame($sa1->id, $payout->closed_by_id);

        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertForbidden()
            ->assertJsonPath('code', 'segregation.approve');
        $this->assertSame(PlatformPayoutStatus::Pending, $payout->fresh()->status);

        $this->actingAs($sa2);
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertOk();
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", [
            'processed_at' => '2026-10-01T10:00:00Z',
            'payment_reference' => 'VIR-1',
        ])->assertForbidden()->assertJsonPath('code', 'segregation.pay');

        $this->actingAs($sa1);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", [
            'processed_at' => '2026-10-01T10:00:00Z',
        ])->assertStatus(422)->assertJsonValidationErrors(['payment_reference']);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", [
            'processed_at' => '2026-10-01T10:00:00Z',
            'payment_reference' => '   ',
        ])->assertStatus(422);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", [
            'processed_at' => '2026-10-01T10:00:00Z',
            'payment_reference' => 'VIR-2026-0042',
        ])->assertOk();

        $payout->refresh();
        $this->assertSame(
            [$sa1->id, $sa2->id, $sa1->id, 'VIR-2026-0042', PlatformPayoutStatus::Paid],
            [$payout->closed_by_id, $payout->approved_by, $payout->paid_by_id, $payout->payment_reference, $payout->status],
        );
        $this->assertNotNull($payout->approved_at);
    }

    public function test_a_super_admin_who_is_staff_of_the_agency_neither_approves_nor_pays_it(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        $payout = $this->closeOne($agency);

        $member = $this->actingAsRole('super_admin');
        AgencyAdminProfile::factory()->create(['user_id' => $member->id, 'agency_id' => $agency->id]);
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertForbidden();

        $founder = $this->actingAsRole('super_admin');
        $agency->forceFill(['primary_admin_id' => $founder->id])->save();
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertForbidden();

        $this->assertSame(PlatformPayoutStatus::Pending, $payout->fresh()->status);
    }

    public function test_an_approval_is_not_replayed(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        $payout = $this->closeOne($agency);

        $approver = $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertOk();
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertStatus(422);

        $this->assertSame($approver->id, $payout->fresh()->approved_by);
        $this->assertInstanceOf(User::class, User::find($approver->id));
    }

    /** TCK-3455 (P293.08) — « personne d'autre ne peut approuver » : dit au clôtureur resté seul, et seulement alors. */
    public function test_le_detail_dit_quand_personne_ne_peut_approuver(): void
    {
        $actif = $this->actingAsRole('super_admin');
        $membre = $this->actingAsRole('super_admin');
        $sa = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        AgencyAdminProfile::factory()->create(['user_id' => $membre->id, 'agency_id' => $agency->id]);
        $payout = $this->closeOne($agency);

        $dit = fn (): bool => $this->getJson("/api/admin/payouts/{$payout->id}")->assertOk()->json('data.no_approver_left');
        $this->assertFalse($dit(), 'un autre super-admin peut approuver');

        // Le compte bloqué garde son profil de plateforme, mais n'ouvre plus de session.
        $actif->forceFill(['status' => UserStatus::Blocked])->save();
        $this->assertTrue($dit(), 'il ne reste que l\'auteur et un membre de l\'agence');

        // Le fondateur de l'agence non plus.
        $actif->forceFill(['status' => UserStatus::Active])->save();
        $agency->forceFill(['primary_admin_id' => $actif->id])->save();
        $this->assertTrue($dit());

        $payout->forceFill(['status' => PlatformPayoutStatus::Cancelled])->save();
        $this->assertFalse($dit(), 'plus rien à approuver');
        $this->assertArrayNotHasKey('no_approver_left', $this->getJson('/api/admin/payouts')->assertOk()->json('data.0'));
        $this->assertSame($sa->id, $payout->fresh()->closed_by_id);
    }

    /** TCK-3455 (P293.08) — un avis par clôture à qui peut approuver, avec SON compte ; aucun à l'auteur. */
    public function test_la_cloture_avertit_les_super_admins_qui_peuvent_approuver(): void
    {
        $autre = $this->actingAsRole('super_admin');
        $membre = $this->actingAsRole('super_admin');
        $bloque = $this->actingAsRole('super_admin');
        $bloque->forceFill(['status' => UserStatus::Blocked])->save();
        $sa = $this->actingAsRole('super_admin');
        [$une, $deux] = Agency::factory()->count(2)->create(['is_verified' => true])->all();
        AgencyAdminProfile::factory()->create(['user_id' => $membre->id, 'agency_id' => $une->id]);
        foreach ([$une, $deux] as $agency) {
            $this->encaisse($agency);
        }

        Notification::fake();
        $this->postJson('/api/admin/payouts/close-period', ['period_end' => '2026-09-30'])->assertCreated()->assertJsonCount(2, 'data');

        foreach ([[$autre, 2], [$membre, 1]] as [$qui, $combien]) {
            $avis = Notification::sent($qui, CodedNotification::class, self::deCode(NotificationCode::PlatformPayoutAwaitingApproval));
            $this->assertCount(1, $avis);
            $this->assertSame(['count' => $combien], $avis->first()->params);
            $this->assertSame('platform_payouts', $avis->first()->target['kind'] ?? null);
        }
        foreach ([$sa, $bloque] as $personne) {
            Notification::assertNotSentTo($personne, CodedNotification::class, self::deCode(NotificationCode::PlatformPayoutAwaitingApproval));
        }
    }

    public function test_la_cloture_d_une_agence_avertit_aussi_et_une_cloture_vide_se_tait(): void
    {
        $autre = $this->actingAsRole('super_admin');
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);

        Notification::fake();
        $this->postJson('/api/admin/payouts/close-period', ['period_end' => '2026-09-30'])->assertCreated();
        $this->assertSame(0, self::nombreDEnvois($autre, NotificationCode::PlatformPayoutAwaitingApproval));

        $this->closeOne($agency);
        $this->assertSame(1, self::nombreDEnvois($autre, NotificationCode::PlatformPayoutAwaitingApproval));
    }

    /**
     * TCK-3471 (P293.09 ; ADR-0039 § 4, amendement du 2026-12-24) — une suspension est temporaire, le lien avec l'agence
     * payée demeure : ni approbation, ni paiement, ni compte au résumé. Le refus nomme son motif.
     *
     * @param  class-string  $profil
     */
    #[DataProvider('membresDeLAgencePayee')]
    public function test_a_member_of_the_paid_agency_even_suspended_neither_approves_nor_pays_it(string $profil, string $statut): void
    {
        $sa1 = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        $payout = $this->closeOne($agency);
        $membre = $this->actingAsRole('super_admin');
        $profil::factory()->create(['user_id' => $membre->id, 'agency_id' => $agency->id, 'status' => $statut]);
        $actionnable = fn () => $this->getJson('/api/admin/payouts/summary')->assertOk()->json('data.actionable_by_me');
        $paiement = ['processed_at' => '2026-10-01T10:00:00Z', 'payment_reference' => 'VIR-1'];

        $this->assertSame(['to_approve' => 0, 'to_pay' => 0], $actionnable());
        $this->withHeader('Accept-Language', 'fr')->postJson("/api/admin/payouts/{$payout->id}/approve")->assertForbidden()
            ->assertJsonPath('code', 'platform_payout.agency_member')
            ->assertJsonPath('message', 'Vous êtes membre de cette agence : une autre personne doit le faire.');

        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertOk();

        $this->actingAs($membre);
        $this->assertSame(['to_approve' => 0, 'to_pay' => 0], $actionnable());
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", $paiement)->assertForbidden()
            ->assertJsonPath('code', 'platform_payout.agency_member');

        $this->actingAs($sa1);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", $paiement)->assertOk();
    }

    /** @return array<string, array{0: class-string, 1: string}> */
    public static function membresDeLAgencePayee(): array
    {
        return [
            'administrateur actif' => [AgencyAdminProfile::class, 'active'],
            'administrateur suspendu' => [AgencyAdminProfile::class, 'suspended'],
            'agent actif' => [AgentProfile::class, 'active'],
            'agent suspendu' => [AgentProfile::class, 'suspended'],
        ];
    }
}
