<?php

namespace Tests\Feature\Payments;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P349.02 (TCK-4015 ; ADR-0158, point 7) — un encaissement saisi à la main ne se date pas dans le futur : le loyer sortait
 * du relevé du mois pour entrer dans celui d'une année à venir. Aucune borne basse.
 */
class DateDEncaissementTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        $this->agence = Agency::factory()->create();
        $this->actingAsApi($this->agencyAdmin($this->agence));
        $this->withHeader('Accept-Language', 'fr');
    }

    /** @return iterable<string, array{string}> */
    public static function gestes(): iterable
    {
        yield 'loyer' => ['loyer'];
        yield 'pénalité' => ['penalite'];
        yield 'acompte' => ['acompte'];
    }

    private function encaisser(string $geste, string $date)
    {
        $bien = Property::factory()->create(['agency_id' => $this->agence->id, 'user_id' => User::factory()]);
        $client = Customer::factory()->create(['agency_id' => $this->agence->id])->id;
        if ($geste === 'acompte') {
            $sejour = Booking::factory()->create([
                'agency_id' => $this->agence->id, 'property_id' => $bien->id, 'customer_id' => $client,
                'status' => BookingStatus::Confirmed, 'total_amount' => 200_000,
            ]);

            return $this->postJson("/api/bookings/{$sejour->id}/payments", ['amount' => 50_000, 'payment_type' => 'deposit', 'paid_at' => $date]);
        }
        $bail = Lease::factory()->create([
            'agency_id' => $this->agence->id, 'property_id' => $bien->id, 'landlord_id' => $bien->user_id,
            'tenant_id' => $client, 'status' => LeaseStatus::Active,
        ]);
        $echeance = LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Late, 'paid_at' => null,
            'amount' => 200_000, 'due_date' => '2026-12-05', 'late_fee_amount' => 10_000, 'late_fee_paid_at' => null,
        ]);

        return $this->postJson("/api/lease-payments/{$echeance->id}/".($geste === 'loyer' ? 'mark-paid' : 'late-fee/mark-paid'), ['paid_at' => $date]);
    }

    #[DataProvider('gestes')]
    public function test_une_date_a_venir_est_refusee(string $geste): void
    {
        foreach (['2026-12-11', '2027-12-04', '2026-12-10T10:00:01Z'] as $date) {
            $this->encaisser($geste, $date)->assertStatus(422)
                ->assertJsonPath('errors.paid_at.0', 'La date de l’encaissement ne peut pas être dans le futur.');
        }
        $this->assertSame(0, LeasePayment::query()->where(fn ($q) => $q->whereNotNull('paid_at')->orWhereNotNull('late_fee_paid_at'))->count());
        $this->assertSame(0, BookingPayment::query()->count());
    }

    #[DataProvider('gestes')]
    public function test_le_jour_meme_et_une_date_passee_sont_gardes(string $geste): void
    {
        $colonne = $geste === 'penalite' ? 'late_fee_paid_at' : 'paid_at';
        foreach (['2026-12-10', '2026-11-04', '1970-01-02'] as $date) {
            $this->encaisser($geste, $date)->assertSuccessful()
                ->assertJsonPath("data.{$colonne}", $date.'T00:00:00+00:00');
        }
    }
}
