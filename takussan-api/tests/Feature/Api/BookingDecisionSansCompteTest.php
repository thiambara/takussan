<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingCounterOffer;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\RentPeriod;
use App\Models\Property;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\EnvoisParCode;
use Tests\TestCase;

/**
 * TCK-3619 (P297.03) — ce que devient la demande d'un client SANS COMPTE : la décision part par SMS au
 * téléphone de sa fiche, avec le motif codé et jamais le message libre ; sans téléphone, rien ne part et la
 * réservation le dit (`customer_reach`) ; une contre-offre, à laquelle il ne peut pas répondre, est refusée.
 */
class BookingDecisionSansCompteTest extends TestCase
{
    use EnvoisParCode, RefreshDatabase;

    private Agency $agency;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-11-15 10:00:00');
        $this->agency = Agency::factory()->create();
        $this->agent = User::factory()->withAgentProfile($this->agency)->create();
        Sanctum::actingAs($this->agent);
    }

    private function client(?string $phone, ?User $compte = null): Customer
    {
        return Customer::factory()->create([
            'agency_id' => $this->agency->id, 'user_id' => $compte?->id, 'phone' => $phone, 'locale' => 'fr',
        ]);
    }

    private function candidature(Customer $customer): Booking
    {
        $bien = Property::factory()->published()->create([
            'agency_id' => $this->agency->id, 'currency' => Currency::XOF, 'title' => 'Studio Yoff',
            'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly, 'price' => '300000',
        ]);

        return Booking::query()->findOrFail($this->postJson('/api/bookings', [
            'kind' => 'application', 'property_id' => $bien->id, 'customer_id' => $customer->id, 'start_date' => '2026-12-01',
        ])->assertCreated()->json('data.id'));
    }

    private function offre(Customer $customer): Booking
    {
        $bien = Property::factory()->published()->create([
            'agency_id' => $this->agency->id, 'currency' => Currency::XOF,
            'contract_type' => ContractType::Sale, 'rent_period' => null, 'price' => '95000000',
        ]);

        return Booking::query()->findOrFail($this->postJson('/api/bookings', [
            'kind' => 'offer', 'property_id' => $bien->id, 'customer_id' => $customer->id, 'total_amount' => 85000000,
        ])->assertCreated()->json('data.id'));
    }

    /** @return array<string, array{string, array<string, string>, NotificationCode}> */
    public static function decisions(): array
    {
        return [
            'acceptation' => ['confirm', [], NotificationCode::BookingConfirmed],
            'refus' => ['reject', ['reason_code' => 'incomplete_file', 'message' => 'Note libre du personnel'], NotificationCode::BookingRejected],
            'annulation' => ['cancel', ['reason' => 'Note libre du personnel'], NotificationCode::BookingCancelled],
        ];
    }

    /** @param  array<string, string>  $corps */
    #[DataProvider('decisions')]
    public function test_ac1_la_decision_part_par_sms_au_telephone_de_la_fiche(string $geste, array $corps, NotificationCode $code): void
    {
        $booking = $this->candidature($this->client('+221 77 123 45 67'));

        $this->postJson("/api/bookings/{$booking->id}/{$geste}", $corps)->assertOk()->assertJsonPath('data.customer_reach', 'sms');

        $envois = self::envoisALaDemande($code);
        $this->assertCount(1, $envois);
        [$avis, $canaux, $destinataire] = $envois->first();
        $this->assertSame(['sms'], $canaux);
        $this->assertSame('+221771234567', $destinataire->routes['sms']);
        // Jamais le message libre : ni dans le texte, ni dans les paramètres mis en file.
        $this->assertStringNotContainsString('Note libre', json_encode($avis->params, JSON_THROW_ON_ERROR));
        app()->setLocale('fr');
        $sms = $avis->toSms($destinataire);
        $this->assertStringContainsString((string) $booking->reference_number, $sms);
        $this->assertStringContainsString('Studio Yoff', $sms);
        $this->assertSame($geste === 'reject', str_contains($sms, 'Motif : Dossier incomplet'));
    }

    public function test_un_refus_sans_motif_code_ne_dit_pas_de_motif(): void
    {
        $booking = $this->candidature($this->client('+221 77 123 45 67'));

        $this->postJson("/api/bookings/{$booking->id}/reject", ['message' => 'Note libre du personnel'])->assertOk();

        [$avis, , $destinataire] = self::envoisALaDemande(NotificationCode::BookingRejected)->sole();
        app()->setLocale('fr');
        $this->assertStringNotContainsString('Motif', $avis->toSms($destinataire));
    }

    /** @param  array<string, string>  $corps */
    #[DataProvider('decisions')]
    public function test_ac2_sans_telephone_valide_rien_ne_part_et_la_reservation_le_dit(string $geste, array $corps, NotificationCode $code): void
    {
        $booking = $this->candidature($this->client('12'));
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.customer_reach', 'none');

        $this->postJson("/api/bookings/{$booking->id}/{$geste}", $corps)->assertOk();

        $this->assertCount(0, self::envoisALaDemande($code));
    }

    /** @param  array<string, string>  $corps */
    #[DataProvider('decisions')]
    public function test_ac3_un_client_avec_compte_garde_son_avis_et_lui_seul(string $geste, array $corps, NotificationCode $code): void
    {
        $compte = User::factory()->create(['phone_verified_at' => null, 'preferred_language' => 'fr']);
        $booking = $this->candidature($this->client('+221 77 123 45 67', $compte));

        $this->postJson("/api/bookings/{$booking->id}/{$geste}", $corps)->assertOk()->assertJsonPath('data.customer_reach', 'account');

        $this->assertSame(1, self::nombreDEnvois($compte, $code));
        $this->assertCount(0, self::envoisALaDemande($code));
        if ($geste === 'reject') {
            $avis = Notification::sent($compte, CodedNotification::class, self::deCode($code))->first();
            $this->assertSame('Note libre du personnel', $avis->params['message']);
            app()->setLocale('fr');
            $this->assertStringNotContainsString('Motif', $avis->toSms($compte));
        }
        // Le client ne lit pas par où l'agence le joint.
        Sanctum::actingAs($compte);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonMissingPath('data.customer_reach');
    }

    public function test_ac4_la_contre_offre_est_refusee_et_n_est_pas_offerte(): void
    {
        $offre = $this->offre($this->client('+221 77 123 45 67'));
        $this->getJson("/api/bookings/{$offre->id}")->assertOk()
            ->assertJsonPath('data.abilities.counter_offer', false)
            ->assertJsonPath('data.abilities.reject', true);

        $this->postJson("/api/bookings/{$offre->id}/counter-offers", ['amount' => 90000000])
            ->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_customer_without_account');
        $this->assertSame(0, BookingCounterOffer::query()->count());
        $this->assertSame(BookingStatus::Pending, $offre->refresh()->status);

        // Avec un compte, elle reste offerte et acceptée.
        $autre = $this->offre($this->client(null, User::factory()->create()));
        $this->getJson("/api/bookings/{$autre->id}")->assertOk()->assertJsonPath('data.abilities.counter_offer', true);
        $this->postJson("/api/bookings/{$autre->id}/counter-offers", ['amount' => 90000000])->assertCreated();
    }

    public function test_l_annulation_d_un_client_sans_compte_n_empeche_pas_celle_des_autres_parties(): void
    {
        $booking = $this->candidature($this->client('+221 77 123 45 67'));
        $collegue = User::factory()->withAgentProfile($this->agency)->create();
        $booking->property->collaborators()->create(['user_id' => $collegue->id, 'role' => 'agent', 'accepted_at' => now()]);

        $this->postJson("/api/bookings/{$booking->id}/cancel", ['reason' => 'x'])->assertOk();

        $this->assertSame(1, self::nombreDEnvois($collegue, NotificationCode::BookingCancelled));
        $this->assertCount(1, self::envoisALaDemande(NotificationCode::BookingCancelled));
    }
}
