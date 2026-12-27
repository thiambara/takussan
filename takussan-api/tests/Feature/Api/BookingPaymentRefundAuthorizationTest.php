<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\PaymentStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\TestCase;

/**
 * TCK-596 (AC4) — qui rembourse un acompte, et qui enregistre un paiement `paid`.
 *
 * `refund` déléguait à `canManageBooking`, qui inclut le CLIENT (TCK-172, pour `store`) : le
 * client faisait passer son propre acompte à `refunded` sans qu'aucun argent ne bouge. `store`
 * comptait `isOwnerAt(agence)` comme du personnel : un autre bailleur de l'agence enregistrait un
 * acompte `paid` sur la réservation d'un autre bailleur.
 */
class BookingPaymentRefundAuthorizationTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    private BookingPayment $payment;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->buildStakeholders();
    }

    private function refundAs(User $user, int $amount = 10_000): TestResponse
    {
        $booking = $this->bookingOfClient();
        $this->payment = $this->paidDeposit($booking);
        // TCK-589 — un compte incarné avec son jeton (step-up frais, `actingAsRole`) le garde.
        if ($user->currentAccessToken() === null) {
            Sanctum::actingAs($user);
        }

        return $this->postJson("/api/booking-payments/{$this->payment->id}/refund", ['refund_amount' => $amount, 'returned_by' => 'agency']);
    }

    private function assertStillPaid(): void
    {
        $this->assertSame(PaymentStatus::Paid, $this->payment->fresh()->status);
    }

    public function test_the_client_cannot_refund_his_own_deposit(): void
    {
        $this->refundAs($this->client)->assertForbidden();
        $this->assertStillPaid();
    }

    public function test_another_landlord_of_the_same_agency_cannot_refund(): void
    {
        $this->refundAs(User::factory()->withOwnerProfile($this->agency)->create())->assertForbidden();
        $this->assertStillPaid();
    }

    public function test_an_agent_without_bookings_refund_cannot_refund(): void
    {
        $this->refundAs($this->agentWithout($this->agency, Capability::BookingsRefund))->assertForbidden();
        $this->assertStillPaid();
    }

    public function test_an_agent_granted_bookings_refund_can_refund(): void
    {
        $this->refundAs($this->agentWith($this->agency, Capability::BookingsRefund))->assertOk();
        $this->assertSame(PaymentStatus::Refunded, $this->payment->fresh()->status);
    }

    public function test_an_agency_admin_can_refund(): void
    {
        $this->refundAs($this->agencyAdmin($this->agency))->assertOk();
        $this->assertSame(PaymentStatus::Refunded, $this->payment->fresh()->status);
    }

    /** La capacité est LUE : le même admin, sans elle, est refusé. */
    public function test_an_agency_admin_without_bookings_refund_cannot_refund(): void
    {
        $this->refundAs($this->adminWithout($this->agency, Capability::BookingsRefund))->assertForbidden();
        $this->assertStillPaid();
    }

    public function test_the_direct_landlord_can_refund(): void
    {
        $this->refundAs($this->landlord)->assertOk();
        $this->assertSame(PaymentStatus::Refunded, $this->payment->fresh()->status);
    }

    /** TCK-3090 (ADR-0144) — hors console, le super-admin n'est partie à rien : il ne rembourse pas. */
    public function test_a_super_admin_cannot_refund_outside_the_console(): void
    {
        // TCK-589 — la 2FA et un step-up frais sont exigés du super-admin : `actingAsRole` les porte.
        $superAdmin = $this->actingAsRole('super_admin');

        $this->refundAs($superAdmin)->assertForbidden();
        $this->assertStillPaid();
    }

    /** Second chemin : le bailleur suspendu dans l'agence reste partie, il perd les écritures (ADR-0031 §2). */
    public function test_a_blocked_direct_landlord_cannot_refund(): void
    {
        OwnerProfile::query()->where('user_id', $this->landlord->id)->update(['status' => 'blocked']);

        $this->refundAs($this->landlord)->assertForbidden();
        $this->assertStillPaid();
    }

    /**
     * VERIF-596 (hors diff, fermé ici) — le bailleur suspendu perd aussi confirmer, refuser et
     * annuler : `BookingPolicy::validate` et `cancel` ne lisaient que `property.user_id`.
     */
    public function test_a_blocked_direct_landlord_cannot_confirm_reject_or_cancel(): void
    {
        OwnerProfile::query()->where('user_id', $this->landlord->id)->update(['status' => 'blocked']);
        Sanctum::actingAs($this->landlord);

        foreach (['confirm', 'reject', 'cancel'] as $gesture) {
            $booking = $this->bookingOfClient();
            $this->postJson("/api/bookings/{$booking->id}/{$gesture}")->assertForbidden();
            $this->assertSame(BookingStatus::Pending, $booking->fresh()->status, $gesture);
        }
    }

    /** Le même bailleur, non suspendu, garde les trois gestes. */
    public function test_an_active_direct_landlord_confirms_rejects_and_cancels(): void
    {
        Sanctum::actingAs($this->landlord);

        foreach (['confirm', 'reject', 'cancel'] as $gesture) {
            $booking = $this->bookingOfClient();
            $this->postJson("/api/bookings/{$booking->id}/{$gesture}", $gesture === 'reject' ? ['reason_code' => 'property_unavailable'] : [])->assertOk();
        }
    }

    /** Second chemin : un admin d'une AUTRE agence, titulaire de la capacité chez lui. */
    public function test_an_admin_of_another_agency_cannot_refund(): void
    {
        $this->refundAs($this->agencyAdmin(Agency::factory()->create()))->assertForbidden();
        $this->assertStillPaid();
    }

    /** Second chemin : un agent suspendu garde sa ligne de collaboration, plus son geste. */
    public function test_a_suspended_agent_granted_the_capability_cannot_refund(): void
    {
        $agent = $this->agentWith($this->agency, Capability::BookingsRefund);
        AgentProfile::query()->where('user_id', $agent->id)->update(['status' => 'suspended']);

        $this->refundAs($agent)->assertForbidden();
        $this->assertStillPaid();
    }

    /** XOF n'a pas de sous-unité : un remboursement de 1 000,50 est refusé. */
    public function test_a_fractional_xof_refund_is_refused(): void
    {
        $this->refundAs($this->landlord, 0)->assertStatus(422);

        $booking = $this->bookingOfClient();
        $payment = $this->paidDeposit($booking);
        $this->postJson("/api/booking-payments/{$payment->id}/refund", ['refund_amount' => 1000.5, 'returned_by' => 'agency'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'booking_payment.refund_fractional');
        $this->assertSame(PaymentStatus::Paid, $payment->fresh()->status);

        $this->postJson("/api/booking-payments/{$payment->id}/refund", ['refund_amount' => '1000.00', 'returned_by' => 'agency'])->assertOk();
    }

    public function test_another_landlord_of_the_same_agency_cannot_record_a_paid_payment(): void
    {
        $booking = $this->bookingOfClient();
        Sanctum::actingAs(User::factory()->withOwnerProfile($this->agency)->create());

        $this->postJson("/api/bookings/{$booking->id}/payments", [
            'amount' => 10_000,
            'payment_type' => BookingPaymentType::Deposit->value,
            'status' => PaymentStatus::Paid->value,
        ])->assertForbidden();

        $this->assertDatabaseCount('booking_payments', 0);
    }

    /** Second chemin : du personnel, mais d'une AUTRE agence. */
    public function test_an_agent_of_another_agency_cannot_record_a_paid_payment(): void
    {
        $booking = $this->bookingOfClient();
        Sanctum::actingAs($this->agencyAgent(Agency::factory()->create()));

        $this->postJson("/api/bookings/{$booking->id}/payments", [
            'amount' => 10_000,
            'payment_type' => BookingPaymentType::Deposit->value,
            'status' => PaymentStatus::Paid->value,
        ])->assertForbidden();

        $this->assertDatabaseCount('booking_payments', 0);
    }

    /** TCK-3007 — `abilities.refund` remplace `can_refund` : le droit, ET un paiement encaissé à rendre. */
    public function test_show_tells_who_can_refund(): void
    {
        $booking = $this->bookingOfClient();
        $this->paidDeposit($booking);

        Sanctum::actingAs($this->client);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.abilities.refund', false);

        Sanctum::actingAs($this->landlord);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.abilities.refund', true);
    }

    /**
     * TCK-1718 (P160.01) — l'agent qui a SAISI le bien d'agence (`properties.user_id` = lui) n'en
     * est pas le bailleur : il rembourse au titre du personnel, donc sous `bookings.refund`, que le
     * rôle système d'agent ne porte pas. Il passait avant tout contrôle de capacité.
     */
    public function test_the_agent_who_entered_the_property_is_judged_by_bookings_refund(): void
    {
        $creator = $this->agencyAgent($this->agency);
        $this->property->forceFill(['user_id' => $creator->id])->save();

        $this->refundAs($creator)->assertForbidden();
        $this->assertStillPaid();

        $this->getJson("/api/bookings/{$this->payment->booking_id}")->assertOk()->assertJsonPath('data.abilities.refund', false);
    }

    /** Second chemin : le même agent créateur, titulaire de `bookings.refund`, rembourse. */
    public function test_the_agent_who_entered_the_property_refunds_with_the_capability(): void
    {
        $creator = $this->agentWith($this->agency, Capability::BookingsRefund);
        $this->property->forceFill(['user_id' => $creator->id])->save();

        $this->refundAs($creator)->assertOk();
        $this->assertSame(PaymentStatus::Refunded, $this->payment->fresh()->status);
    }

    /** Un bailleur de l'agence qui est aussi son agent reste bailleur du bien qu'il a saisi. */
    public function test_a_landlord_who_is_also_staff_still_refunds_his_own_property(): void
    {
        AgentProfile::factory()->create(['user_id' => $this->landlord->id, 'agency_id' => $this->agency->id]);

        $this->refundAs($this->landlord)->assertOk();
    }

    /**
     * TCK-3478 (P290.04 ; ADR-0031, amendement du 2026-12-24, point 2) — administrateur de l'agence de la
     * réservation et agent d'une autre : l'argent se touche depuis l'espace de la première seulement, comme la fiche.
     */
    public function test_staff_touch_the_money_only_from_the_space_of_the_bookings_agency(): void
    {
        $double = $this->agencyAdmin($this->agency);
        $ailleurs = AgentProfile::factory()->create(['user_id' => $double->id, 'agency_id' => Agency::factory()->create()->id]);
        $ici = AgencyAdminProfile::query()->where('user_id', $double->id)->sole();
        $booking = $this->bookingOfClient(['total_amount' => 100_000]);
        $payment = $this->paidDeposit($booking);
        Sanctum::actingAs($double);

        $this->sousLEspace("agent:{$ailleurs->id}");
        $this->getJson("/api/bookings/{$booking->id}")->assertForbidden();
        $this->postJson("/api/bookings/{$booking->id}/confirm")->assertForbidden();
        $this->encaisser($booking)->assertForbidden();
        $this->rembourser($payment)->assertForbidden();
        $this->assertSame([$payment->id], $booking->payments()->pluck('id')->all());
        $this->assertSame(PaymentStatus::Paid, $payment->fresh()->status);

        $this->sousLEspace("agency_admin:{$ici->id}");
        $this->encaisser($booking)->assertCreated();
        $this->rembourser($payment)->assertOk();
        $this->postJson("/api/bookings/{$booking->id}/confirm")->assertOk();
    }

    /** Le bailleur direct n'est pas borné par l'espace : il agit sur SON bien, même depuis une autre agence. */
    public function test_the_direct_landlord_keeps_the_money_from_another_space(): void
    {
        $ailleurs = AgentProfile::factory()->create(['user_id' => $this->landlord->id, 'agency_id' => Agency::factory()->create()->id]);
        $booking = $this->bookingOfClient(['total_amount' => 100_000]);
        $payment = $this->paidDeposit($booking);
        Sanctum::actingAs($this->landlord);

        $this->sousLEspace("agent:{$ailleurs->id}");
        $this->encaisser($booking)->assertCreated();
        $this->rembourser($payment)->assertOk();
    }

    private function sousLEspace(string $profil): void
    {
        $this->withHeaders(['X-Profile-Id' => $profil]);
    }

    private function encaisser(Booking $booking): TestResponse
    {
        return $this->postJson("/api/bookings/{$booking->id}/payments", [
            'amount' => 10_000,
            'payment_type' => BookingPaymentType::Deposit->value,
            'status' => PaymentStatus::Paid->value,
        ]);
    }

    private function rembourser(BookingPayment $payment): TestResponse
    {
        return $this->postJson("/api/booking-payments/{$payment->id}/refund", ['refund_amount' => 10_000, 'returned_by' => 'agency']);
    }
}
