<?php

namespace Tests\Support;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * Angle 320 — une agence, son administrateur, un agent, un bailleur et un client avec compte ; une
 * réservation et son acompte, une facture, chacun derrière un checkout Wave ouvert. Le règlement
 * passe par le webhook signé, le remboursement par l'événement que prennent Orange Money et Lemon
 * Squeezy (Wave n'en documente aucun).
 */
trait SceneDePaiementEnLigne
{
    use CreatesAgencyMembers;

    private const SECRET_WAVE = 'wave_secret_320';

    protected Agency $agency;

    protected User $admin;

    protected User $agent;

    protected User $landlord;

    protected User $client;

    protected Customer $customer;

    protected Property $property;

    protected Integration $integration;

    protected function monterLaScene(): void
    {
        $this->agency = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agency);
        $this->agent = $this->agencyAgent($this->agency);
        $this->landlord = User::factory()->create(['preferred_language' => 'fr']);
        OwnerProfile::factory()->create(['user_id' => $this->landlord->id, 'agency_id' => $this->agency->id]);
        $this->client = User::factory()->create(['preferred_language' => 'fr']);
        $this->customer = Customer::factory()->create([
            'agency_id' => $this->agency->id, 'user_id' => $this->client->id,
            'first_name' => 'Awa', 'last_name' => 'Diop',
        ]);
        $this->property = Property::factory()->create([
            'agency_id' => $this->agency->id, 'user_id' => $this->landlord->id, 'title' => 'Villa des Almadies',
        ]);
        $this->integration = Integration::factory()->create([
            'agency_id' => $this->agency->id,
            'provider' => 'wave',
            'is_active' => true,
            'credentials' => ['api_key' => 'k', 'webhook_secret' => self::SECRET_WAVE],
        ]);
    }

    /** @param  array<string, mixed>  $reservation */
    protected function acompte(BookingStatus $statut = BookingStatus::Confirmed, array $reservation = [], string $txn = 'cs_320_acompte'): BookingPayment
    {
        $booking = Booking::factory()->create([
            'property_id' => $this->property->id,
            'customer_id' => $this->customer->id,
            'agency_id' => $this->agency->id,
            'created_by_id' => $this->agent->id,
            'currency' => Currency::XOF,
            'total_amount' => 100_000,
            'deposit_amount' => 30_000,
            'status' => $statut,
            'confirmed_at' => $statut === BookingStatus::Confirmed ? now() : null,
            ...$reservation,
        ]);

        return BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'amount' => 30_000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending,
            'paid_at' => null,
            'transaction_id' => $txn,
            'payment_type' => BookingPaymentType::Deposit,
            'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => $txn]],
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    protected function facture(array $attributs = [], string $txn = 'cs_320_facture'): Invoice
    {
        return Invoice::factory()->create([
            'customer_id' => $this->customer->id,
            'agency_id' => $this->agency->id,
            'issued_by_id' => $this->agent->id,
            'status' => InvoiceStatus::Sent,
            'subtotal' => 50_000,
            'tax_rate' => 0,
            'tax_amount' => 0,
            'total_amount' => 50_000,
            'currency' => Currency::XOF,
            'transaction_id' => $txn,
            'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => $txn]],
            ...$attributs,
        ]);
    }

    protected function reglerParWebhook(string $txn, ?int $montant = null): TestResponse
    {
        return $this->evenementWave('checkout.session.completed', $txn, $montant);
    }

    protected function evenementWave(string $type, string $txn, ?int $montant = null): TestResponse
    {
        $corps = json_encode([
            'type' => $type,
            'data' => ['id' => $txn] + ($montant !== null ? ['amount' => (string) $montant, 'currency' => 'XOF'] : []),
        ]);
        $ts = time();

        return $this->call('POST', '/api/webhooks/payments/wave/'.$this->integration->webhook_token, [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_WAVE_SIGNATURE' => "t={$ts},v1=".hash_hmac('sha256', $ts.'.'.$corps, self::SECRET_WAVE),
        ], $corps);
    }

    protected function rembourserParLeFournisseur(Model $payable, int $montant): int
    {
        return app(PaymentGatewayService::class)->applyEventToMatchingPayment(new PaymentEvent(
            'wave',
            PaymentEvent::TYPE_REFUNDED,
            $payable->transaction_id,
            ['amount' => (string) $montant, 'currency' => 'XOF'],
            WebhookAuthority::of($this->integration),
        ));
    }

    /** @return list<int> les comptes qui ont reçu ce code dans leur cloche, un par ligne, triés */
    protected static function avises(NotificationCode $code): array
    {
        return AppNotification::query()->where('code', $code->value)->orderBy('user_id')
            ->pluck('user_id')->map(fn ($id): int => (int) $id)->all();
    }

    /** @return list<int> */
    protected static function ids(User ...$comptes): array
    {
        $ids = array_map(fn (User $u): int => (int) $u->id, $comptes);
        sort($ids);

        return $ids;
    }
}
