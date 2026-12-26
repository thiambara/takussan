<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Booking\ExpirePendingBookingsJob;
use App\Jobs\ExpireBookings;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\BookingDossierItem;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\RentPeriod;
use App\Models\Property;
use App\Models\User;
use App\Services\Booking\BookingExpirationService;
use App\Services\Notifications\NotificationRenderer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-2872 (ADR-0110 § 2) — « Demander » une pièce manquante : le client est prévenu par
 * `booking.dossier_piece_requested` (référence, bien, pièce codée), au plus une fois par pièce et
 * par 24 h (429), jamais pour une pièce reçue (422). Le geste est celui du personnel de l'agence.
 *
 * TCK-3853 (P325.03, ADR-0110 amendé le 2026-12-25) — la première demande d'une pièce tient la demande trois jours.
 */
class BookingDossierRequestTest extends TestCase
{
    use RefreshDatabase;

    private User $agent;

    private User $client;

    private Customer $customer;

    private Property $monthly;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-11-15 10:00:00');

        $agency = Agency::factory()->create();
        $this->agent = User::factory()->withAgentProfile($agency)->create();
        $this->client = User::factory()->create();
        $this->customer = Customer::factory()->create(['agency_id' => $agency->id, 'user_id' => $this->client->id]);
        $this->monthly = Property::factory()->published()->create([
            'agency_id' => $agency->id, 'currency' => Currency::XOF,
            'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly, 'price' => '300000',
        ]);
    }

    private function application(?Customer $customer = null): Booking
    {
        Sanctum::actingAs($this->agent);

        return Booking::query()->findOrFail($this->postJson('/api/bookings', [
            'kind' => 'application', 'property_id' => $this->monthly->id,
            'customer_id' => ($customer ?? $this->customer)->id, 'start_date' => '2026-12-01',
        ])->assertCreated()->json('data.id'));
    }

    private function sent(): int
    {
        return AppNotification::query()
            ->where('user_id', $this->client->id)
            ->where('code', NotificationCode::BookingDossierPieceRequested->value)
            ->count();
    }

    public function test_ac3_requesting_a_piece_notifies_the_customer_then_429_within_24_hours(): void
    {
        $booking = $this->application();

        Sanctum::actingAs($this->agent);
        $this->postJson("/api/bookings/{$booking->id}/dossier/employment_certificate/request")
            ->assertOk()
            ->assertJsonPath('data.piece', 'employment_certificate')
            ->assertJsonPath('data.requested_at', '2026-11-15T10:00:00+00:00')
            ->assertJsonPath('data.customer_notified', true);

        $avis = AppNotification::query()->where('user_id', $this->client->id)
            ->where('code', NotificationCode::BookingDossierPieceRequested->value)->sole();
        $this->assertSame('employment_certificate', $avis->params['piece']);
        $this->assertSame($booking->reference_number, $avis->params['reference']);
        $this->assertEquals(['kind' => 'booking', 'id' => $booking->id], array_intersect_key((array) $avis->target, ['kind' => 1, 'id' => 1]));

        $this->travel(23)->hours();
        $this->postJson("/api/bookings/{$booking->id}/dossier/employment_certificate/request")
            ->assertStatus(429)->assertJsonPath('code', 'booking.dossier_request_throttled');
        $this->assertSame(1, $this->sent());

        // Une autre pièce n'est pas bornée par la première.
        $this->postJson("/api/bookings/{$booking->id}/dossier/payslips/request")->assertOk();

        $this->travel(2)->hours();
        $this->postJson("/api/bookings/{$booking->id}/dossier/employment_certificate/request")->assertOk();
        $this->assertSame(3, $this->sent());
    }

    public function test_the_piece_is_rendered_by_its_label_never_by_its_code(): void
    {
        $code = NotificationCode::BookingDossierPieceRequested;
        $this->assertSame(NotificationCode::PARAM_DOSSIER_PIECE, $code->params()['piece']);

        $texte = app(NotificationRenderer::class)->format($code, ['reference' => 'BK-1', 'property' => 'Villa', 'piece' => 'employment_certificate'], 'fr', 'Africa/Dakar');
        $this->assertSame('attestation de travail', $texte['piece']);
        $this->assertSame('employment certificate', app(NotificationRenderer::class)->format($code, ['piece' => 'employment_certificate'], 'en', 'UTC')['piece']);
    }

    public function test_a_received_piece_is_not_requested(): void
    {
        $booking = $this->application();
        Sanctum::actingAs($this->client);
        $this->post("/api/bookings/{$booking->id}/dossier/identity/document", [
            'file' => UploadedFile::fake()->create('cni.pdf', 12, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();

        Sanctum::actingAs($this->agent);
        $this->postJson("/api/bookings/{$booking->id}/dossier/identity/request")
            ->assertStatus(422)->assertJsonPath('code', 'booking.dossier_piece_received');
        $this->assertSame(0, $this->sent());
    }

    public function test_only_the_staff_requests_and_never_on_a_closed_request(): void
    {
        $booking = $this->application();

        Sanctum::actingAs($this->client);
        $this->postJson("/api/bookings/{$booking->id}/dossier/payslips/request")->assertForbidden();

        $booking->forceFill(['status' => BookingStatus::Rejected])->save();
        Sanctum::actingAs($this->agent);
        $this->postJson("/api/bookings/{$booking->id}/dossier/payslips/request")
            ->assertStatus(422)->assertJsonPath('code', 'booking.dossier_closed');
        $this->assertSame(0, $this->sent());
    }

    public function test_a_customer_without_account_is_not_notified_but_the_request_is_dated(): void
    {
        $sansCompte = Customer::factory()->create(['agency_id' => $this->monthly->agency_id, 'user_id' => null]);
        $booking = $this->application($sansCompte);

        Sanctum::actingAs($this->agent);
        $this->postJson("/api/bookings/{$booking->id}/dossier/payslips/request")
            ->assertOk()->assertJsonPath('data.customer_notified', false);

        $this->assertNotNull($booking->dossierItems()->where('piece', 'payslips')->value('requested_at'));
        $this->assertSame(0, AppNotification::query()->where('code', NotificationCode::BookingDossierPieceRequested->value)->count());
    }

    private function demander(Booking $booking, string $piece): TestResponse
    {
        Sanctum::actingAs($this->agent);

        return $this->postJson("/api/bookings/{$booking->id}/dossier/{$piece}/request");
    }

    private function deposer(Booking $booking, string $piece): TestResponse
    {
        Sanctum::actingAs($this->client);

        return $this->post("/api/bookings/{$booking->id}/dossier/{$piece}/document", [
            'file' => UploadedFile::fake()->create('piece.pdf', 12, 'application/pdf'),
        ], ['Accept' => 'application/json']);
    }

    /** Les deux expirations automatiques, à `$quand`. */
    private function balayer(string $quand): void
    {
        $this->travelTo($quand);
        (new ExpirePendingBookingsJob)->handle(app(BookingExpirationService::class));
        (new ExpireBookings)->handle();
    }

    private function assertEcheance(?string $attendue, Booking $booking): void
    {
        Sanctum::actingAs($this->agent);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.response_deadline', $attendue);
    }

    private function assertExpireeEntre(Booking $booking, string $ouverteA, string $expireeA): void
    {
        $this->balayer($ouverteA);
        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status, "encore ouverte à {$ouverteA}");
        $this->balayer($expireeA);
        $this->assertSame(BookingStatus::Expired, $booking->fresh()->status, "expirée à {$expireeA}");
        $this->assertSame(BookingExpirationService::REASON_AUTO, $booking->fresh()->expiry_reason);
    }

    /** @return list<mixed> la date limite de chaque avis, dans l'ordre */
    private function datesLimites(): array
    {
        return AppNotification::query()->where('user_id', $this->client->id)
            ->where('code', NotificationCode::BookingDossierPieceRequested->value)
            ->orderBy('id')->get()->map(fn (AppNotification $n) => $n->params['deadline'])->all();
    }

    public function test_une_piece_demandee_a_47_h_se_depose_encore_a_49_h(): void
    {
        $booking = $this->application();
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($booking, 'employment_certificate')->assertOk();

        $this->assertSame(['2026-11-20T09:00:00+00:00'], $this->datesLimites());
        $this->assertEcheance('2026-11-20T09:00:00+00:00', $booking);
        $this->balayer('2026-11-17 11:00:00');
        $this->assertSame(BookingStatus::Pending, $booking->fresh()->status);
        $this->deposer($booking, 'employment_certificate')->assertCreated();

        // Au dépôt, le seuil de l'agence repart : ses 48 h entières.
        $this->assertEcheance('2026-11-19T11:00:00+00:00', $booking);
        $this->assertExpireeEntre($booking, '2026-11-19 10:59:00', '2026-11-19 11:00:00');
    }

    public function test_sans_depot_le_seuil_repart_a_la_fin_des_trois_jours(): void
    {
        $booking = $this->application();
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($booking, 'payslips')->assertOk();

        $this->travelTo('2026-11-20 09:00:01');
        $this->assertEcheance('2026-11-22T09:00:00+00:00', $booking);
        $this->assertExpireeEntre($booking, '2026-11-22 08:59:00', '2026-11-22 09:00:00');
    }

    public function test_redemander_la_meme_piece_ne_prolonge_pas(): void
    {
        $booking = $this->application();
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($booking, 'payslips')->assertOk();
        $this->travelTo('2026-11-18 10:00:00');
        $this->demander($booking, 'payslips')->assertOk();

        $this->assertSame(['2026-11-20T09:00:00+00:00', '2026-11-20T09:00:00+00:00'], $this->datesLimites());
        $this->assertEcheance('2026-11-20T09:00:00+00:00', $booking);
    }

    public function test_deux_pieces_demandees_tiennent_jusqu_a_la_derniere(): void
    {
        $booking = $this->application();
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($booking, 'payslips')->assertOk();
        $this->travelTo('2026-11-18 09:00:00');
        $this->demander($booking, 'identity')->assertOk();
        $this->deposer($booking, 'payslips')->assertCreated();

        $this->assertEcheance('2026-11-21T09:00:00+00:00', $booking);
        $this->travelTo('2026-11-20 12:00:00');
        $this->deposer($booking, 'identity')->assertCreated();
        $this->assertEcheance('2026-11-22T12:00:00+00:00', $booking);
    }

    /** Un document supprimé rend la pièce manquante : la tenue reprend, sans dépasser ses trois jours. */
    public function test_un_document_supprime_rend_la_tenue_a_la_piece(): void
    {
        $booking = $this->application();
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($booking, 'payslips')->assertOk();
        $this->deposer($booking, 'payslips')->assertCreated();
        $this->assertEcheance('2026-11-19T09:00:00+00:00', $booking);

        BookingDossierItem::query()->where('booking_id', $booking->id)->where('piece', 'payslips')->sole()->document->delete();
        $this->assertEcheance('2026-11-20T09:00:00+00:00', $booking);
    }

    public function test_une_echeance_deja_plus_lointaine_ne_raccourcit_pas(): void
    {
        $this->monthly->agency->update(['settings' => ['booking_pending_expiry_hours' => 144]]);
        $booking = $this->application();
        $this->demander($booking, 'payslips')->assertOk();

        $this->assertSame(['2026-11-21T10:00:00+00:00'], $this->datesLimites());
        $this->assertEcheance('2026-11-21T10:00:00+00:00', $booking);
    }

    public function test_une_demande_sans_echeance_n_en_gagne_pas_et_l_avis_se_lit_sans_date(): void
    {
        $this->monthly->agency->update(['settings' => ['booking_pending_expiry_hours' => 0]]);
        $booking = $this->application();
        $this->demander($booking, 'payslips')->assertOk();

        $this->assertEcheance(null, $booking);
        $avis = AppNotification::query()->where('code', NotificationCode::BookingDossierPieceRequested->value)->sole();
        $this->assertNull($avis->params['deadline']);
        foreach (['body', 'sms'] as $surface) {
            $texte = app(NotificationRenderer::class)->render(NotificationCode::BookingDossierPieceRequested, $avis->params, 'fr', null, $surface);
            $this->assertStringContainsString('bulletins de salaire', $texte);
            $this->assertStringNotContainsString('avant le', $texte);
            $this->assertStringNotContainsString('—', $texte);
        }
    }

    public function test_l_avis_dit_la_date_limite_dans_le_fuseau_du_client(): void
    {
        $params = ['reference' => 'BK-1', 'property' => 'Villa', 'piece' => 'payslips', 'deadline' => '2026-11-20T09:00:00+00:00'];
        $rendu = fn (string $langue, string $surface): string => app(NotificationRenderer::class)
            ->render(NotificationCode::BookingDossierPieceRequested, $params, $langue, 'Africa/Dakar', $surface);

        foreach (['body', 'sms'] as $surface) {
            $this->assertStringContainsString('avant le 20 novembre 2026 09:00', $rendu('fr', $surface));
            $this->assertStringContainsString('before November 20, 2026 9:00 AM', $rendu('en', $surface));
        }
    }

    /** L'offre datée par l'acheteur garde sa date ; une offre sans date suit la règle de la candidature. */
    public function test_seule_l_offre_sans_date_est_tenue(): void
    {
        $offre = [
            'property_id' => $this->monthly->id, 'customer_id' => $this->customer->id, 'agency_id' => $this->monthly->agency_id,
            'status' => BookingStatus::Pending, 'kind' => BookingKind::Offer,
        ];
        $datee = Booking::factory()->create($offre + ['offer_expires_at' => '2026-11-18', 'expires_at' => '2026-11-18 23:59:59']);
        $sansDate = Booking::factory()->create($offre + ['offer_expires_at' => null, 'expires_at' => null]);
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($datee, 'proof_of_funds')->assertOk();
        $this->demander($sansDate, 'proof_of_funds')->assertOk();

        $this->assertSame(['2026-11-18T23:59:59+00:00', '2026-11-20T09:00:00+00:00'], $this->datesLimites());
        $this->assertEcheance('2026-11-18T23:59:59+00:00', $datee);
        $this->assertEcheance('2026-11-20T09:00:00+00:00', $sansDate);
        $this->balayer('2026-11-19 00:15:00');
        $this->assertSame([BookingStatus::Expired, BookingStatus::Pending], [$datee->fresh()->status, $sansDate->fresh()->status]);
    }

    /** Demandée avant la colonne, la pièce n'a pas de première date : la redemander ne tient rien. */
    public function test_une_piece_deja_demandee_avant_la_regle_garde_son_echeance(): void
    {
        $booking = $this->application();
        DB::table('booking_dossier_items')->where('booking_id', $booking->id)->where('piece', 'payslips')->update(['requested_at' => now()]);
        $this->travelTo('2026-11-16 11:00:00');
        $this->demander($booking, 'payslips')->assertOk();

        $this->assertEcheance('2026-11-17T10:00:00+00:00', $booking);
        $this->assertExpireeEntre($booking, '2026-11-17 09:59:00', '2026-11-17 10:00:00');
    }

    public function test_l_expiration_demandee_a_la_main_ne_regarde_pas_les_pieces(): void
    {
        $booking = $this->application();
        $this->demander($booking, 'payslips')->assertOk();

        $this->assertFalse(app(BookingExpirationService::class)->expire($booking->fresh(), BookingExpirationService::REASON_DEADLINE));
        $this->assertTrue(app(BookingExpirationService::class)->expireBookingManually($booking->fresh()));
    }

    /** Relues puis écartées, les demandes tenues prendraient les places du paquet (`BATCH_SIZE`) : le balayage ne les choisit pas. */
    public function test_les_demandes_tenues_ne_prennent_pas_de_place_dans_le_balayage(): void
    {
        $candidature = [
            'property_id' => $this->monthly->id, 'customer_id' => $this->customer->id, 'agency_id' => $this->monthly->agency_id,
            'status' => BookingStatus::Pending, 'kind' => BookingKind::Application, 'expires_at' => null,
        ];
        [$tenue, $deposee, $echue] = Booking::factory()->count(3)->create($candidature)->all();
        $this->travelTo('2026-11-17 09:00:00');
        $this->demander($tenue, 'payslips')->assertOk();
        $this->demander($deposee, 'payslips')->assertOk();
        $this->deposer($deposee, 'payslips')->assertCreated();

        DB::enableQueryLog();
        $this->balayer('2026-11-17 11:00:00');
        $relues = array_filter(DB::getQueryLog(), fn (array $q): bool => preg_match('/from "bookings".*for update/', $q['query']) === 1);

        $this->assertSame([$echue->id], array_values(array_unique(array_merge(...array_column($relues, 'bindings')))));
        $this->assertSame(BookingStatus::Expired, $echue->fresh()->status);
    }

    public function test_la_liste_lit_les_pieces_demandees_en_une_requete(): void
    {
        foreach (range(1, 3) as $_) {
            $this->demander($this->application(), 'payslips')->assertOk();
        }
        Sanctum::actingAs($this->agent);
        DB::enableQueryLog();
        $lignes = $this->getJson('/api/bookings')->assertOk()->json('data');
        $lectures = array_filter(DB::getQueryLog(), fn (array $q): bool => str_contains($q['query'], 'first_requested_at'));

        $this->assertSame(array_fill(0, 3, '2026-11-18T10:00:00+00:00'), array_column($lignes, 'response_deadline'));
        $this->assertCount(1, $lectures);
    }
}
