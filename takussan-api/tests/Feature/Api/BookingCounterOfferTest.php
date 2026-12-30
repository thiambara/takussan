<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Booking\ExpirePendingBookingsJob;
use App\Jobs\ExpireBookings;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\BookingCounterOffer;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\CounterOfferStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\RentPeriod;
use App\Models\Property;
use App\Models\User;
use App\Services\Booking\BookingExpirationService;
use App\Services\Notifications\NotificationRenderer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-2873 (ADR-0110 § 5) — la contre-offre sur une offre d'achat : proposée par le personnel de
 * l'agence du bien, acceptée (l'offre prend son montant et passe `confirmed`) ou déclinée (l'offre
 * reste en attente à son montant d'origine) par le client, remplacée par une plus récente, ou échue
 * par la tâche d'expiration. Le statut de la réservation ne change pas pendant la contre-offre :
 * `awaiting` le dit.
 */
class BookingCounterOfferTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private User $client;

    private Customer $customer;

    private Property $sale;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-11-15 10:00:00');

        $this->agency = Agency::factory()->create();
        $this->agent = User::factory()->withAgentProfile($this->agency)->create();
        $this->client = User::factory()->create();
        $this->customer = Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $this->client->id]);
        $this->sale = Property::factory()->published()->create([
            'agency_id' => $this->agency->id, 'currency' => Currency::XOF,
            'contract_type' => ContractType::Sale, 'rent_period' => null, 'price' => '95000000',
        ]);
    }

    private function offer(?string $jusquAu = null): Booking
    {
        Sanctum::actingAs($this->agent);
        $id = $this->postJson('/api/bookings', [
            'kind' => 'offer', 'property_id' => $this->sale->id,
            'customer_id' => $this->customer->id, 'total_amount' => 85000000,
            ...($jusquAu !== null ? ['offer_expires_at' => $jusquAu] : []),
        ])->assertCreated()->json('data.id');

        return Booking::query()->findOrFail($id);
    }

    /** @param  array<string, mixed>  $data */
    private function propose(Booking $booking, array $data = []): TestResponse
    {
        Sanctum::actingAs($this->agent);

        return $this->postJson("/api/bookings/{$booking->id}/counter-offers", $data + ['amount' => 90000000]);
    }

    private function answer(Booking $booking, int $counterOfferId, string $answer, ?User $as = null): TestResponse
    {
        Sanctum::actingAs($as ?? $this->client);

        return $this->postJson("/api/bookings/{$booking->id}/counter-offers/{$counterOfferId}/{$answer}");
    }

    private function notifications(User $user, NotificationCode $code): Collection
    {
        return AppNotification::query()->where('user_id', $user->id)->where('code', $code->value)->get();
    }

    public function test_ac1_the_agent_counters_and_the_customer_is_notified(): void
    {
        $booking = $this->offer();

        $id = $this->propose($booking, ['message' => 'Le vendeur descend à 90 M.'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.total_amount', 85000000)
            ->assertJsonPath('data.awaiting', 'customer')
            ->assertJsonPath('data.counter_offer.amount', 90000000)
            ->assertJsonPath('data.counter_offer.message', 'Le vendeur descend à 90 M.')
            // J+3 par défaut.
            ->assertJsonPath('data.counter_offer.valid_until', '2026-11-18')
            ->assertJsonPath('data.counter_offer.status', 'pending')
            ->json('data.counter_offer.id');

        $avis = $this->notifications($this->client, NotificationCode::BookingCounterOfferReceived)->sole();
        $this->assertSame($booking->reference_number, $avis->params['reference']);
        $this->assertSame('2026-11-18', $avis->params['valid_until']);
        $this->assertEquals(90000000, $avis->params['amount']['amount']);

        // Le client lit la même chose dans sa réservation.
        Sanctum::actingAs($this->client);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()
            ->assertJsonPath('data.awaiting', 'customer')
            ->assertJsonPath('data.counter_offer.id', $id);

        // Entrée au journal de la réservation.
        $this->assertTrue(Activity::query()->where('subject_type', Booking::class)->where('subject_id', $booking->id)
            ->where('event', 'counter_offer_proposed')->exists());
    }

    public function test_ac2_the_customer_accepts_the_offer_is_confirmed_at_the_new_amount(): void
    {
        $booking = $this->offer();
        $id = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');

        $this->answer($booking, $id, 'accept')->assertOk()
            ->assertJsonPath('data.status', 'confirmed')
            ->assertJsonPath('data.total_amount', 90000000)
            ->assertJsonPath('data.counter_offer.status', 'accepted')
            ->assertJsonPath('data.awaiting', null);

        $booking->refresh();
        $this->assertSame(BookingStatus::Confirmed, $booking->status);
        $this->assertNotNull($booking->confirmed_at);
        $this->assertSame('90000000.00', (string) $booking->total_amount);

        // L'agence est prévenue de la réponse ; le client, de la confirmation (chemin d'acceptation).
        $avis = $this->notifications($this->agent, NotificationCode::BookingCounterOfferAnswered)->sole();
        $this->assertSame('accepted', $avis->params['answer']);
        $this->assertSame(1, $this->notifications($this->client, NotificationCode::BookingConfirmed)->count());
        // P351.05 — la réponse du client suffit : pas un second avis de confirmation.
        $this->assertSame(0, AppNotification::query()->where('code', NotificationCode::BookingConfirmedStakeholder->value)->count());
        $this->assertStringContainsString(
            'a accepté votre contre-proposition',
            app(NotificationRenderer::class)->render(NotificationCode::BookingCounterOfferAnswered, $avis->params, 'fr'),
        );
    }

    public function test_ac3_the_customer_declines_the_offer_stays_pending_at_its_amount(): void
    {
        $booking = $this->offer();
        $id = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');

        $this->answer($booking, $id, 'decline')->assertOk()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.total_amount', 85000000)
            ->assertJsonPath('data.counter_offer.status', 'declined')
            ->assertJsonPath('data.awaiting', 'agency');

        $this->assertSame('85000000.00', (string) $booking->refresh()->total_amount);
        $this->assertSame(BookingStatus::Pending, $booking->status);
        $this->assertSame('declined', $this->notifications($this->agent, NotificationCode::BookingCounterOfferAnswered)->sole()->params['answer']);

        // Déclinée, elle ne s'accepte plus.
        $this->answer($booking, $id, 'accept')->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_not_open');
    }

    public function test_a_new_counter_offer_supersedes_the_pending_one(): void
    {
        $booking = $this->offer();
        $premiere = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');
        $seconde = $this->propose($booking, ['amount' => 88000000])->assertCreated()
            ->assertJsonPath('data.counter_offer.amount', 88000000)
            ->json('data.counter_offer.id');

        $this->assertSame(CounterOfferStatus::Superseded, BookingCounterOffer::query()->findOrFail($premiere)->status);
        $this->assertSame(CounterOfferStatus::Pending, BookingCounterOffer::query()->findOrFail($seconde)->status);
        $this->answer($booking, $premiere, 'accept')->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_not_open');
        $this->answer($booking, $seconde, 'accept')->assertOk()->assertJsonPath('data.total_amount', 88000000);
    }

    public function test_ac5_an_overdue_counter_offer_expires_by_the_task_and_cannot_be_accepted(): void
    {
        $booking = $this->offer();
        $id = $this->propose($booking, ['valid_until' => '2026-11-16'])->assertCreated()->json('data.counter_offer.id');

        // Le dernier jour compte jusqu'au soir (Dakar).
        $this->travelTo('2026-11-16 23:00:00');
        Sanctum::actingAs($this->client);
        $this->getJson("/api/bookings/{$booking->id}")->assertJsonPath('data.awaiting', 'customer');

        $this->travelTo('2026-11-17 09:00:00');
        // Échue avant même le passage de la tâche.
        $this->answer($booking, $id, 'accept')->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_expired');

        (new ExpireBookings)->handle();

        $this->assertSame(CounterOfferStatus::Expired, BookingCounterOffer::query()->findOrFail($id)->status);
        // L'offre n'est pas touchée.
        $this->assertSame(BookingStatus::Pending, $booking->refresh()->status);
        $this->assertSame('85000000.00', (string) $booking->total_amount);
        $this->assertTrue(Activity::query()->where('subject_id', $booking->id)->where('event', 'counter_offer_expired')->exists());

        $this->answer($booking, $id, 'accept')->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_expired');
        $this->getJson("/api/bookings/{$booking->id}")
            ->assertJsonPath('data.awaiting', 'agency')
            ->assertJsonPath('data.counter_offer.status', 'expired');
    }

    public function test_ac4_counter_offer_on_an_application_or_a_stay_is_refused(): void
    {
        $monthly = Property::factory()->published()->create([
            'agency_id' => $this->agency->id, 'currency' => Currency::XOF,
            'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly, 'price' => '300000',
        ]);
        Sanctum::actingAs($this->agent);
        $application = Booking::query()->findOrFail($this->postJson('/api/bookings', [
            'kind' => 'application', 'property_id' => $monthly->id,
            'customer_id' => $this->customer->id, 'start_date' => '2026-12-01',
        ])->assertCreated()->json('data.id'));
        $stay = Booking::factory()->create([
            'property_id' => $monthly->id, 'agency_id' => $this->agency->id, 'customer_id' => $this->customer->id,
            'kind' => BookingKind::Stay, 'status' => BookingStatus::Pending,
        ]);

        $this->propose($application)->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_not_allowed');
        $this->propose($stay)->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_not_allowed');
        $this->assertSame(0, BookingCounterOffer::query()->count());

        // Une offre qui n'est plus en attente non plus.
        $offer = $this->offer();
        $offer->update(['status' => BookingStatus::Rejected]);
        $this->propose($offer)->assertStatus(422)->assertJsonPath('code', 'booking.counter_offer_not_allowed');
    }

    public function test_only_the_customer_answers_and_only_the_agency_staff_counters(): void
    {
        $booking = $this->offer();
        $id = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');

        $autreClient = User::factory()->create();
        Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $autreClient->id]);
        $this->answer($booking, $id, 'accept', $autreClient)->assertForbidden();
        $this->answer($booking, $id, 'decline', $autreClient)->assertForbidden();
        // L'agent ne répond pas à la place du client.
        $this->answer($booking, $id, 'accept', $this->agent)->assertForbidden();

        // Le client ne contre-propose pas ; le personnel d'une autre agence non plus.
        Sanctum::actingAs($this->client);
        $this->postJson("/api/bookings/{$booking->id}/counter-offers", ['amount' => 80000000])->assertForbidden();
        $ailleurs = User::factory()->withAgentProfile(Agency::factory()->create())->create();
        Sanctum::actingAs($ailleurs);
        $this->postJson("/api/bookings/{$booking->id}/counter-offers", ['amount' => 80000000])->assertForbidden();

        $this->assertSame(CounterOfferStatus::Pending, BookingCounterOffer::query()->findOrFail($id)->status);
    }

    public function test_a_counter_offer_is_answered_only_through_its_own_booking(): void
    {
        $booking = $this->offer();
        $id = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');
        $autre = $this->offer();

        // Le client de `$autre` est le même : seul le lien réservation ↔ contre-offre l'arrête.
        $this->answer($autre, $id, 'accept')->assertNotFound();
        $this->assertSame(CounterOfferStatus::Pending, BookingCounterOffer::query()->findOrFail($id)->status);
    }

    public function test_the_amount_and_the_validity_are_bounded(): void
    {
        $booking = $this->offer();

        $this->propose($booking, ['amount' => 0])->assertStatus(422)->assertJsonValidationErrors('amount');
        $this->propose($booking, ['amount' => 90000000.5])->assertStatus(422)->assertJsonValidationErrors('amount');
        $this->propose($booking, ['valid_until' => '2026-12-16'])->assertStatus(422)->assertJsonValidationErrors('valid_until');
        $this->propose($booking, ['valid_until' => '2026-11-14'])->assertStatus(422)->assertJsonValidationErrors('valid_until');
        $this->propose($booking, ['message' => str_repeat('a', 501)])->assertStatus(422)->assertJsonValidationErrors('message');
        $this->propose($booking, ['valid_until' => '2026-12-15'])->assertCreated()->assertJsonPath('data.counter_offer.valid_until', '2026-12-15');
    }

    public function test_the_list_serves_the_counter_offer_and_who_must_act(): void
    {
        $booking = $this->offer();
        $this->propose($booking)->assertCreated();

        Sanctum::actingAs($this->agent);
        $ligne = collect($this->getJson('/api/bookings')->assertOk()->json('data'))->firstWhere('id', $booking->id);
        $this->assertSame('customer', $ligne['awaiting']);
        $this->assertEquals(90000000, $ligne['counter_offer']['amount']);
    }

    /** Les deux expirations automatiques, à `$quand`. */
    private function balayer(string $quand): void
    {
        $this->travelTo($quand);
        (new ExpirePendingBookingsJob)->handle(app(BookingExpirationService::class));
        (new ExpireBookings)->handle();
    }

    private function assertEcheance(string $attendue, Booking $booking): void
    {
        Sanctum::actingAs($this->agent);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.response_deadline', $attendue);
    }

    private function assertExpireeEntre(Booking $booking, string $ouverteA, string $expireeA, string $raison): void
    {
        $this->balayer($ouverteA);
        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status, "encore ouverte à {$ouverteA}");
        $this->balayer($expireeA);
        $this->assertSame(BookingStatus::Expired, $booking->fresh()->status, "expirée à {$expireeA}");
        $this->assertSame($raison, $booking->fresh()->expiry_reason);
    }

    /** P299.02 (TCK-3537, ADR-0110 amendé le 2026-12-24) — le seuil de 48 h coupait l'offre avant les trois jours promis. */
    public function test_an_open_counter_offer_holds_the_offer_until_its_validity(): void
    {
        $booking = $this->offer();
        $this->travelTo('2026-11-16 17:00:00');
        $id = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');

        $this->balayer('2026-11-17 11:00:00');

        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status);
        $this->assertEcheance('2026-11-19T23:59:59+00:00', $booking);
        $this->answer($booking, $id, 'accept')->assertOk()->assertJsonPath('data.status', 'confirmed');
    }

    public function test_after_a_decline_the_agency_has_its_whole_threshold(): void
    {
        $booking = $this->offer();
        $this->travelTo('2026-11-16 17:00:00');
        $id = $this->propose($booking)->json('data.counter_offer.id');
        $this->travelTo('2026-11-17 09:00:00');
        $this->answer($booking, $id, 'decline')->assertOk();

        $this->assertEcheance('2026-11-19T09:00:00+00:00', $booking);
        $this->assertExpireeEntre($booking, '2026-11-19 08:59:00', '2026-11-19 09:00:00', 'auto');
    }

    public function test_after_the_counter_offer_lapses_the_agency_has_its_whole_threshold(): void
    {
        $booking = $this->offer();
        $this->propose($booking, ['valid_until' => '2026-11-17'])->assertCreated();

        // Échue et pas encore passée `expired` par la tâche : la même échéance.
        $this->travelTo('2026-11-18 00:01:00');
        $this->assertEcheance('2026-11-19T23:59:59+00:00', $booking);
        $this->balayer('2026-11-18 00:15:00');
        $this->assertSame(CounterOfferStatus::Expired, BookingCounterOffer::query()->sole()->status);
        $this->assertEcheance('2026-11-19T23:59:59+00:00', $booking);
        $this->assertExpireeEntre($booking, '2026-11-19 23:59:00', '2026-11-20 00:00:00', 'auto');
    }

    public function test_the_date_the_customer_chose_stays_a_ceiling_once_the_counter_offer_is_closed(): void
    {
        $booking = $this->offer();
        $booking->update(['offer_expires_at' => '2026-11-16', 'expires_at' => '2026-11-16 23:59:59']);
        $id = $this->propose($booking, ['valid_until' => '2026-11-20'])->json('data.counter_offer.id');

        $this->balayer('2026-11-18 09:00:00');
        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status);

        $this->answer($booking, $id, 'decline')->assertOk();
        $this->assertEcheance('2026-11-16T23:59:59+00:00', $booking);
        $this->balayer('2026-11-18 09:15:00');
        $this->assertSame('deadline', $booking->fresh()->expiry_reason);
    }

    /** P325.01 (TCK-3757) — la date de l'acheteur l'emporte aussi sur le seuil qui repart après une contre-offre. */
    public function test_after_a_closed_counter_offer_the_date_the_customer_chose_replaces_the_threshold(): void
    {
        $refusee = $this->offer('2026-12-05');
        $echue = $this->offer('2026-12-05');
        $id = $this->propose($refusee)->assertCreated()->json('data.counter_offer.id');
        $this->propose($echue, ['valid_until' => '2026-11-16'])->assertCreated();
        $this->answer($refusee, $id, 'decline')->assertOk();

        $this->balayer('2026-11-25 10:00:00');

        foreach ([$refusee, $echue] as $offre) {
            $this->assertSame(BookingStatus::Pending, $offre->fresh()->status);
            $this->assertEcheance('2026-12-05T23:59:59+00:00', $offre);
        }
        $this->balayer('2026-12-06 00:15:00');
        $this->assertSame(['deadline', 'deadline'], [$refusee->fresh()->expiry_reason, $echue->fresh()->expiry_reason]);
    }

    public function test_a_default_deadline_does_not_cut_before_the_threshold(): void
    {
        $booking = $this->offer();
        $this->assertSame('2026-11-22 10:00:00', $booking->expires_at->toDateTimeString());
        $id = $this->propose($booking, ['valid_until' => '2026-11-30'])->json('data.counter_offer.id');

        $this->balayer('2026-11-24 10:00:00');
        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status);

        $this->answer($booking, $id, 'decline')->assertOk();
        $this->assertExpireeEntre($booking, '2026-11-26 09:59:00', '2026-11-26 10:00:00', 'auto');
    }

    public function test_without_an_agency_threshold_a_default_deadline_leaves_48_hours(): void
    {
        // TCK-3576 — l'offre porte ses 7 jours d'avant le réglage à 0 : saisie après, elle n'en recevrait aucun.
        $booking = $this->offer();
        $this->agency->update(['settings' => ['booking_pending_expiry_hours' => 0]]);
        $id = $this->propose($booking, ['valid_until' => '2026-11-30'])->json('data.counter_offer.id');
        $this->travelTo('2026-11-24 10:00:00');
        $this->answer($booking, $id, 'decline')->assertOk();

        $this->assertEcheance('2026-11-26T10:00:00+00:00', $booking);
        $this->assertExpireeEntre($booking, '2026-11-26 09:59:00', '2026-11-26 10:00:00', 'deadline');
    }

    public function test_expire_now_still_closes_an_offer_with_an_open_counter_offer(): void
    {
        $booking = $this->offer();
        $this->propose($booking)->assertCreated();

        Sanctum::actingAs($this->agent);
        $this->postJson("/api/bookings/{$booking->id}/expire-now")->assertOk();

        $this->assertSame('manual', $booking->fresh()->expiry_reason);
    }

    /** Contre-proposée entre la lecture du balayage et son verrou : la relecture sous verrou la voit. */
    public function test_a_counter_offer_made_during_the_sweep_holds_the_offer(): void
    {
        $booking = $this->offer();
        $this->travelTo('2026-11-17 11:00:00');
        $this->propose($booking)->assertCreated();

        $service = app(BookingExpirationService::class);

        $this->assertFalse($service->expire($booking->fresh(), BookingExpirationService::REASON_AUTO));
        $this->assertFalse($service->expire($booking->fresh(), BookingExpirationService::REASON_DEADLINE));
        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status);
    }

    /** Un paquet plein d'offres tenues par leur contre-offre ne retarde pas l'expiration d'une demande échue. */
    public function test_held_offers_do_not_fill_the_sweep(): void
    {
        $offre = ['property_id' => $this->sale->id, 'customer_id' => $this->customer->id, 'agency_id' => $this->agency->id,
            'created_by_id' => $this->agent->id, 'status' => BookingStatus::Pending, 'kind' => BookingKind::Offer];
        $tenues = Booking::factory()->count(BookingExpirationService::BATCH_SIZE)->create($offre);
        BookingCounterOffer::query()->insert($tenues->map(fn (Booking $b) => [
            'booking_id' => $b->id, 'amount' => 90000000, 'valid_until' => '2026-11-20', 'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
        ])->all());
        $echue = Booking::factory()->create($offre);

        $this->balayer('2026-11-17 11:00:00');

        $this->assertSame(BookingStatus::Expired, $echue->fresh()->status);
        $this->assertSame(BookingExpirationService::BATCH_SIZE, Booking::query()->where('status', BookingStatus::Pending)->count());
    }

    /** P325.01 (TCK-3757) — ni un paquet plein d'offres dont l'acheteur a choisi la date. */
    public function test_offers_dated_by_the_customer_do_not_fill_the_sweep(): void
    {
        $offre = ['property_id' => $this->sale->id, 'customer_id' => $this->customer->id, 'agency_id' => $this->agency->id,
            'created_by_id' => $this->agent->id, 'status' => BookingStatus::Pending, 'kind' => BookingKind::Offer];
        Booking::factory()->count(BookingExpirationService::BATCH_SIZE)->create($offre + ['offer_expires_at' => '2026-12-05', 'expires_at' => '2026-12-05 23:59:59']);
        $echue = Booking::factory()->create($offre);

        $this->balayer('2026-11-17 11:00:00');

        $this->assertSame(BookingStatus::Expired, $echue->fresh()->status);
    }

    /** La liste de l'agence lit l'échéance en sparse fieldset : sans la date du client, `null` plutôt qu'une date fausse. */
    public function test_the_list_reads_the_deadline_only_with_every_column_it_depends_on(): void
    {
        $booking = $this->offer();
        $this->propose($booking)->assertCreated();
        Sanctum::actingAs($this->agent);
        $champs = 'id,status,agency_id,created_at,expires_at,expired_at,kind,start_date';

        $this->getJson("/api/bookings?fields[bookings]={$champs},offer_expires_at")->assertOk()
            ->assertJsonPath('data.0.response_deadline', '2026-11-18T23:59:59+00:00');
        $this->getJson("/api/bookings?fields[bookings]={$champs}")->assertOk()
            ->assertJsonPath('data.0.response_deadline', null);
    }

    /**
     * TCK-3769 (P327.01) — sur un bien vendu ou archivé, l'agence ne contre-propose plus : le client recevrait un avis
     * pour une offre que personne ne peut accepter.
     */
    #[DataProvider('statutsRetires')]
    public function test_aucune_contre_offre_ne_part_sur_un_bien_vendu_ou_archive(PropertyStatus $statut): void
    {
        $booking = $this->offer();
        $droit = function () use ($booking): bool {
            Sanctum::actingAs($this->agent);

            return $this->getJson("/api/bookings/{$booking->id}")->assertOk()->json('data.abilities.counter_offer');
        };
        $this->assertTrue($droit());

        $this->sale->update(['status' => $statut]);
        $this->assertFalse($droit());
        $this->propose($booking)->assertStatus(422)->assertJsonPath('code', 'booking.property_unavailable');
        $this->assertSame(0, BookingCounterOffer::query()->count());
        $this->assertCount(0, $this->notifications($this->client, NotificationCode::BookingCounterOfferReceived));

        // Les autres statuts ne changent rien.
        $this->sale->update(['status' => PropertyStatus::Unavailable]);
        $this->assertTrue($droit());
        $this->propose($booking)->assertCreated();
    }

    /** TCK-3769 — partie avant que le bien soit retiré, la contre-offre ne s'accepte plus et se décline toujours. */
    #[DataProvider('statutsRetires')]
    public function test_la_contre_offre_deja_partie_se_decline_sans_s_accepter(PropertyStatus $statut): void
    {
        $booking = $this->offer();
        $id = $this->propose($booking)->assertCreated()->json('data.counter_offer.id');
        $this->sale->update(['status' => $statut]);

        Sanctum::actingAs($this->client);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()
            ->assertJsonPath('data.abilities.answer_counter_offer', true)
            ->assertJsonPath('data.property.status', $statut->value);
        // La carte de « Mes réservations » lit le même statut, demandé dans ses champs.
        $this->getJson('/api/bookings?include=property&fields[bookings]=id,property_id,agency_id&fields[properties]=id,title,status')->assertOk()
            ->assertJsonPath('data.0.property.status', $statut->value);

        $this->answer($booking, $id, 'accept')->assertStatus(422)->assertJsonPath('code', 'booking.property_unavailable');
        $this->assertSame(CounterOfferStatus::Pending, BookingCounterOffer::query()->sole()->status);
        $this->answer($booking, $id, 'decline')->assertOk();
    }

    /** TCK-3769 — le verrou du bien se prend avant celui de la réservation, comme à l'acceptation : une vente concurrente attend. */
    public function test_contre_proposer_verrouille_le_bien_puis_la_reservation(): void
    {
        $booking = $this->offer();
        $verrous = [];
        DB::listen(function ($q) use (&$verrous): void {
            if (str_contains($q->sql, 'for update') && preg_match('/from "(properties|bookings)"/', $q->sql, $m) === 1) {
                $verrous[] = $m[1];
            }
        });
        $this->propose($booking)->assertCreated();
        $this->assertSame(['properties', 'bookings'], array_slice($verrous, 0, 2));
    }

    /** @return array<string, array{PropertyStatus}> */
    public static function statutsRetires(): array
    {
        return ['vendu' => [PropertyStatus::Sold], 'archivé' => [PropertyStatus::Archived]];
    }
}
