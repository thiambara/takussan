<?php

namespace Tests\Feature\Lecture;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CancellationBy;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * TCK-3243 (P267.04, ADR-0138 amendé) — supprimer un bien ne change pas qui agit sur ses réservations : le bailleur, d'agence
 * ou hôte individuel, lit, refuse, annule et rembourse comme avant ; un autre bailleur reste refusé ; le suspendu lit et n'agit pas.
 */
class ReservationsDUnBienEnCorbeilleTest extends ApiTestCase
{
    use RefreshDatabase;

    private User $bailleur;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        // La 2FA : l'hôte individuel administre son espace, et rembourser l'exige de lui (`RequireTwoFactor`).
        $this->bailleur = User::factory()->withTwoFactor()->create();
    }

    /** @return array<string, array{bool, bool}> [bien d'une agence, bien supprimé] */
    public static function cas(): array
    {
        return [
            'agence, en place' => [true, false], 'agence, supprimé' => [true, true],
            'hôte individuel, en place' => [false, false], 'hôte individuel, supprimé' => [false, true],
        ];
    }

    private function poser(bool $agence, bool $supprime): void
    {
        $agenceDuBien = $agence ? Agency::factory()->create() : null;
        if ($agenceDuBien !== null) {
            OwnerProfile::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $agenceDuBien->id]);
        }
        $this->bien = Property::factory()->create([...($agenceDuBien !== null ? ['agency_id' => $agenceDuBien->id] : []), 'user_id' => $this->bailleur->id]);
        if ($supprime) {
            $this->bien->delete();
        }
    }

    private function reservation(BookingStatus $statut = BookingStatus::Pending): Booking
    {
        return Booking::factory()->create([
            'property_id' => $this->bien->id, 'agency_id' => $this->bien->agency_id, 'status' => $statut,
            'created_by_id' => User::factory()->create()->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->bien->agency_id, 'user_id' => User::factory()->create()->id])->id,
            'start_date' => now()->addMonth(), 'end_date' => now()->addMonth()->addDays(3),
        ]);
    }

    private function acompte(): BookingPayment
    {
        return BookingPayment::factory()->paid()->create(['booking_id' => $this->reservation(BookingStatus::Cancelled)->id, 'amount' => 60000]);
    }

    #[DataProvider('cas')]
    public function test_ac1_le_bailleur_lit_refuse_annule_et_rembourse(bool $agence, bool $supprime): void
    {
        $this->poser($agence, $supprime);
        [$aRefuser, $aAnnuler, $acompte] = [$this->reservation(), $this->reservation(), $this->acompte()];
        $this->actingAsApi($this->bailleur);

        $this->assertEqualsCanonicalizing(
            [$aRefuser->id, $aAnnuler->id, $acompte->booking_id],
            array_column($this->getJson('/api/bookings')->assertOk()->json('data'), 'id'),
        );
        $aptitudes = $this->getJson("/api/bookings/{$aRefuser->id}")->assertOk()->json('data.abilities');
        $this->assertSame([true, true], [$aptitudes['reject'], $aptitudes['cancel']]);
        $this->assertTrue(collect($this->getJson('/api/bookings?include=abilities')->json('data'))->firstWhere('id', $aAnnuler->id)['abilities']['cancel']);

        $this->postJson("/api/bookings/{$aRefuser->id}/reject", ['reason' => 'Le logement n\'est plus à louer'])->assertOk();
        $this->postJson("/api/bookings/{$aAnnuler->id}/cancel")->assertOk();
        $this->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 60000, 'returned_by' => 'landlord'])->assertOk();

        $this->assertSame(BookingStatus::Rejected, $aRefuser->fresh()->status);
        // Son annulation, pas celle de l'agence : c'est ce que l'avis au client en dit.
        $this->assertSame([BookingStatus::Cancelled, CancellationBy::Owner], [$aAnnuler->fresh()->status, $aAnnuler->fresh()->cancellation_by]);
        $this->assertSame(PaymentStatus::Refunded, $acompte->fresh()->status);
    }

    #[DataProvider('cas')]
    public function test_ac2_un_autre_bailleur_reste_refuse(bool $agence, bool $supprime): void
    {
        $this->poser($agence, $supprime);
        [$demande, $acompte] = [$this->reservation(), $this->acompte()];
        $autre = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autre->id, 'agency_id' => $this->bien->agency_id]);
        $this->actingAsApi($autre);

        $this->assertSame([], $this->getJson('/api/bookings')->assertOk()->json('data'));
        $this->getJson("/api/bookings/{$demande->id}")->assertForbidden();
        $this->postJson("/api/bookings/{$demande->id}/reject")->assertForbidden();
        $this->postJson("/api/bookings/{$demande->id}/cancel")->assertForbidden();
        $this->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 1000])->assertForbidden();
    }

    public function test_ac3_le_bailleur_suspendu_lit_et_n_agit_pas(): void
    {
        $this->poser(true, true);
        [$demande, $acompte] = [$this->reservation(), $this->acompte()];
        OwnerProfile::query()->where('user_id', $this->bailleur->id)->update(['status' => OwnerProfileStatus::Blocked->value]);
        $this->actingAsApi($this->bailleur);

        $this->getJson("/api/bookings/{$demande->id}")->assertOk();
        $this->postJson("/api/bookings/{$demande->id}/reject")->assertForbidden();
        $this->postJson("/api/bookings/{$demande->id}/cancel")->assertForbidden();
        $this->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 1000])->assertForbidden();
    }
}
