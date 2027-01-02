<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Tests\ApiTestCase;

/**
 * TCK-285 — `POST /api/{paymentType}/{paymentId}/verify`, la vérification
 * FORCÉE auprès du fournisseur.
 *
 * `PaymentGatewayService::verify` (0/14) et `::extractProvider` (0/11) ne
 * s'exécutaient jamais, et la route n'avait aucun test. C'est le chemin
 * qu'un agent emprunte quand un client dit « j'ai payé et vous ne le voyez
 * pas » : il écrit le statut d'un paiement à partir d'une réponse du
 * fournisseur, sans qu'aucun humain ne valide le montant.
 *
 * Le trafic sortant est intercepté par `Http::fake()` — le test ne dépend
 * d'aucun réseau.
 */
class PaymentGatewayVerifyTest extends ApiTestCase
{
    use RefreshDatabase;

    private const TXN = 'cs_wave_verify';

    private Agency $agency;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        // TCK-587 — un profil ADMIN, pas `['agency_id' => …]` : ce raccourci fabrique un bailleur,
        // qui n'a plus le périmètre de l'agence (ADR-0031).
        $this->admin = User::factory()->create();
        $this->materializeRoleProfile($this->admin, 'agency_admin', $this->agency);
        $this->agency->update(['primary_admin_id' => $this->admin->id]);

        Integration::factory()->create([
            'agency_id' => $this->agency->id,
            'provider' => 'wave',
            'is_active' => true,
            'credentials' => ['api_key' => 'k', 'webhook_secret' => 's'],
        ]);
    }

    // ─── Les trois types de paiement ─────────────────────────────

    public function test_a_successful_verification_marks_a_booking_payment_as_paid(): void
    {
        $this->fakeWave('succeeded');
        $payment = $this->bookingPayment();

        $this->actingAs($this->admin)
            ->postJson("/api/booking-payments/{$payment->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.status', PaymentStatus::Paid->value)
            ->assertJsonPath('data.provider_status', 'success');

        $this->assertSame(PaymentStatus::Paid, $payment->refresh()->status);
    }

    /**
     * TCK-4102 — la session ouverte chez le compte de la plateforme se vérifie chez lui, même quand l'agence a
     * branché le sien depuis : l'autre compte ne connaît pas cette session.
     */
    public function test_verification_asks_the_account_that_opened_the_checkout(): void
    {
        $this->fakeWave('succeeded');
        $opener = Integration::factory()->create([
            'agency_id' => null,
            'provider' => 'wave',
            'is_active' => true,
            'credentials' => ['api_key' => 'cle_de_la_plateforme', 'webhook_secret' => 's'],
        ]);
        $payment = $this->leasePayment();
        $payment->forceFill(['metadata' => ['gateway' => [
            'provider' => 'wave', 'transaction_id' => self::TXN, 'integration_id' => $opener->id,
        ]]])->save();
        $opener->delete();

        $this->actingAs($this->admin)->postJson("/api/lease-payments/{$payment->id}/verify")->assertOk();

        Http::assertSent(fn ($request): bool => $request->hasHeader('Authorization', 'Bearer cle_de_la_plateforme'));
        Http::assertNotSent(fn ($request): bool => $request->hasHeader('Authorization', 'Bearer k'));
    }

    public function test_a_successful_verification_marks_a_lease_payment_as_paid(): void
    {
        $this->fakeWave('succeeded');
        $payment = $this->leasePayment();

        $this->actingAs($this->admin)
            ->postJson("/api/lease-payments/{$payment->id}/verify")
            ->assertOk();

        $this->assertSame(PaymentStatus::Paid, $payment->refresh()->status);
    }

    /**
     * RALLUMÉ le 2026-08-16 — la sonde a fait exactement ce pour quoi elle avait été écrite.
     *
     * Ce test était SUSPENDU sur `Schema::hasColumn('invoices', 'transaction_id')`, parce
     * que la branche `invoices` de la passerelle était morte par schéma de deux façons
     * indépendantes : la colonne n'existait pas (donc `verify()` sortait en `null` avant
     * même d'interroger le fournisseur), et `initiate()` lisait `$payment->amount` là où une
     * facture porte `total_amount` (donc 422 « montant non positif » sur TOUTE facture).
     *
     * La migration `2026_08_16_090000_add_gateway_columns_to_invoices_table` et
     * `PaymentGatewayService::amountDue()` ont fermé les deux. La sonde s'est éteinte
     * d'elle-même, sans que personne n'ait à se souvenir de venir la retirer — c'est tout
     * l'intérêt de sonder la CAUSE plutôt que le symptôme.
     *
     * ⚠️ Le diagnostic d'origine SOUS-ESTIMAIT la portée, et il faut le dire : il concluait
     * « la branche invoices est morte ». En réalité `paymentsForEvent()` interroge les TROIS
     * payables par `transaction_id` à chaque webhook — la requête sur `invoices` levait donc
     * `Unknown column` sur MySQL et, la boucle étant dans une transaction, annulait le
     * paiement de réservation ou de loyer trouvé aux tours précédents. **Aucun paiement,
     * d'aucun type, ne pouvait être confirmé en production.** Invisible ici parce que SQLite
     * rend 0 ligne en silence là où MySQL lève. Voir
     * `PaymentGatewaySchemaContractTest` et ardoise D-51.
     */
    public function test_a_successful_verification_marks_an_invoice_as_paid(): void
    {
        $this->fakeWave('succeeded');
        $invoice = $this->invoice();

        $this->actingAs($this->admin)
            ->postJson("/api/invoices/{$invoice->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.provider_status', 'success');
    }

    // ─── Les chemins d'échec ─────────────────────────────────────

    public function test_a_failed_verification_does_not_mark_the_payment_as_paid(): void
    {
        $this->fakeWave('failed');
        $payment = $this->bookingPayment();

        $this->actingAs($this->admin)
            ->postJson("/api/booking-payments/{$payment->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.provider_status', 'failed');

        $this->assertNotSame(PaymentStatus::Paid, $payment->refresh()->status);
    }

    public function test_a_payment_without_a_transaction_id_is_not_verified_at_all(): void
    {
        // Sans identifiant de transaction il n'y a rien à interroger : le
        // service doit rendre null SANS toucher au paiement et SANS appeler
        // le fournisseur. Appeler avec un identifiant vide interrogerait
        // l'URL de collection du fournisseur — une réponse arbitraire
        // pourrait alors marquer le paiement payé.
        Http::fake();
        $payment = $this->bookingPayment(['transaction_id' => null, 'metadata' => []]);

        $this->actingAs($this->admin)
            ->postJson("/api/booking-payments/{$payment->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.provider_status', null);

        $this->assertSame(PaymentStatus::Pending, $payment->refresh()->status);
        Http::assertNothingSent();
    }

    public function test_a_payment_without_any_integration_is_not_verified(): void
    {
        Http::fake();
        Integration::query()->delete();
        $payment = $this->bookingPayment();

        $this->actingAs($this->admin)
            ->postJson("/api/booking-payments/{$payment->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.provider_status', null);

        $this->assertSame(PaymentStatus::Pending, $payment->refresh()->status);
        Http::assertNothingSent();
    }

    // ─── Autorisation ────────────────────────────────────────────

    public function test_the_admin_of_another_agency_cannot_force_a_verification(): void
    {
        // Forcer une vérification écrit un statut de paiement : c'est une
        // mutation, et elle doit rester dans les murs de l'agence.
        $this->fakeWave('succeeded');
        $payment = $this->bookingPayment();

        $otherAgency = Agency::factory()->create();
        $intruder = User::factory()->create(['agency_id' => $otherAgency->id]);

        $this->actingAs($intruder)
            ->postJson("/api/booking-payments/{$payment->id}/verify")
            ->assertForbidden();

        $this->assertSame(PaymentStatus::Pending, $payment->refresh()->status);
        Http::assertNothingSent();
    }

    public function test_an_unknown_payment_type_is_a_404(): void
    {
        $this->actingAs($this->admin)
            ->postJson('/api/widgets/1/verify')
            ->assertNotFound();
    }

    // ─── Le verbe et le débit (TCK-3180, P264.01 et P264.05) ─────

    /** La vérification écrit un statut : `GET` et `HEAD` ne la portent plus. */
    public function test_la_verification_ne_se_lit_plus(): void
    {
        $this->fakeWave('succeeded');
        $payment = $this->leasePayment();
        $this->actingAs($this->admin);

        $this->getJson("/api/lease-payments/{$payment->id}/verify")->assertStatus(405);
        $this->call('HEAD', "/api/lease-payments/{$payment->id}/verify")->assertStatus(405);

        $this->assertSame(PaymentStatus::Pending, $payment->refresh()->status);
        Http::assertNothingSent();
    }

    /** 12 par minute par compte ET par paiement : la 13e n'appelle pas le fournisseur, un autre paiement passe. */
    public function test_la_verification_est_bornee_par_compte_et_par_paiement(): void
    {
        $this->fakeWave('processing');
        $payment = $this->leasePayment();
        $autre = $this->bookingPayment();
        $this->actingAs($this->admin);

        for ($i = 1; $i <= 12; $i++) {
            $this->postJson("/api/lease-payments/{$payment->id}/verify")->assertOk();
        }
        Http::assertSentCount(12);
        $this->postJson("/api/lease-payments/{$payment->id}/verify")->assertStatus(429);
        Http::assertSentCount(12);

        $this->postJson("/api/booking-payments/{$autre->id}/verify")->assertOk();
    }

    /** 30 par minute par compte, tous paiements confondus ; la borne d'un compte ne touche pas celle d'un autre. */
    public function test_la_verification_est_bornee_par_compte(): void
    {
        $this->fakeWave('processing');
        $payments = [$this->leasePayment(), $this->leasePayment(), $this->leasePayment()];
        $collegue = User::factory()->create();
        $this->materializeRoleProfile($collegue, 'agency_admin', $this->agency);
        $this->actingAs($this->admin);

        for ($i = 0; $i < 30; $i++) {
            $this->postJson("/api/lease-payments/{$payments[$i % 3]->id}/verify")->assertOk();
        }
        $this->postJson("/api/lease-payments/{$payments[0]->id}/verify")->assertStatus(429);
        Http::assertSentCount(30);

        $this->actingAs($collegue)->postJson("/api/lease-payments/{$payments[0]->id}/verify")->assertOk();
    }

    // ─── Helpers ─────────────────────────────────────────────────

    private function fakeWave(string $status): void
    {
        Http::fake([
            '*/v1/checkout/sessions/*' => Http::response([
                'id' => self::TXN,
                'payment_status' => $status,
            ], 200),
        ]);
    }

    /** @param array<string,mixed> $attributes */
    private function bookingPayment(array $attributes = []): BookingPayment
    {
        $property = Property::factory()->create(['agency_id' => $this->agency->id]);
        $booking = Booking::factory()->create([
            'property_id' => $property->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agency->id])->id,
            'agency_id' => $this->agency->id,
            'currency' => Currency::XOF,
        ]);

        return BookingPayment::factory()->create(array_merge([
            'booking_id' => $booking->id,
            'amount' => 50000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending,
            'transaction_id' => self::TXN,
            'payment_type' => BookingPaymentType::Deposit,
            'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => self::TXN]],
        ], $attributes));
    }

    private function leasePayment(): LeasePayment
    {
        $lease = Lease::factory()->create(['agency_id' => $this->agency->id]);

        return LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => Customer::factory()->create(['agency_id' => $this->agency->id])->id,
            'amount' => 50000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending,
            'transaction_id' => self::TXN,
            'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => self::TXN]],
        ]);
    }

    private function invoice(): Invoice
    {
        return Invoice::factory()->create([
            'agency_id' => $this->agency->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agency->id])->id,
            'subtotal' => 50000,
            'total_amount' => 50000,
            'currency' => Currency::XOF,
            // La COLONNE, comme sur les deux payables voisins : `verify()` lit
            // `$payment->transaction_id`, jamais l'empreinte dans `metadata`. Cette fixture
            // ne la posait pas — elle ne le pouvait pas, la colonne n'existait pas avant la
            // migration du 2026-08-16 (D-51).
            'transaction_id' => self::TXN,
            'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => self::TXN]],
        ]);
    }
}
