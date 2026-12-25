<?php

namespace Tests\Feature\Api;

use App\Http\Resources\BookingResource;
use App\Jobs\ExpireBookings;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\RentPeriod;
use App\Models\Property;
use App\Models\User;
use App\Services\Booking\BookingExpirationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-575 — la confirmation d'une demande de réservation promettait « sous 48h » en dur, alors que
 * le délai est PAR AGENCE (`booking_pending_expiry_hours`, 1 à 168 h, 0 = désactivé) et qu'une
 * seconde échéance, `expires_at`, s'applique aussi (7 jours par défaut, job `ExpireBookings`) —
 * sauf pour une agence à 0, dont la demande sans échéance envoyée n'en reçoit aucune (TCK-3576).
 *
 * Mesuré le 2026-09-24 sur la pile locale : `POST /api/bookings` rendait `expires_at` = création
 * + 7 jours pour une agence au seuil par défaut de 48 h. `expires_at` seul ne dit donc pas la
 * vérité ; `response_deadline` est la première des deux échéances qui s'appliquera.
 */
class BookingResponseDeadlineTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Sanctum::actingAs(User::factory()->create());
        $this->travelTo(now()->startOfSecond());
    }

    /**
     * @param  array<string,mixed>|null  $settings
     * @param  array<string,mixed>  $corps
     */
    private function reserverChez(?array $settings, array $corps = [], bool $sansAgence = false): array
    {
        $property = Property::factory()->create([
            'agency_id' => $sansAgence ? null : Agency::factory()->create(['settings' => $settings])->id,
            'contract_type' => ContractType::Rent,
            'rent_period' => RentPeriod::Daily,
            'price' => '20000',
        ]);

        // Le payload du tunnel public : ni montant, ni `customer_id`, ni `expires_at`.
        return $this->postJson('/api/bookings', [
            'property_id' => $property->id,
            // Au-delà des 7 jours : le jour d'arrivée borne l'échéance (TCK-3761).
            'start_date' => now()->addDays(12)->toDateString(),
            'end_date' => now()->addDays(15)->toDateString(),
            ...$corps,
        ])->assertCreated()->json('data');
    }

    public function test_seuil_par_defaut_de_l_agence_48_h_et_non_les_7_jours_d_expires_at(): void
    {
        $data = $this->reserverChez(null);

        $this->assertSame(now()->addHours(48)->utc()->format(DATE_ATOM), $data['response_deadline']);
        // Le champ qu'on aurait pu afficher tel quel : il dit 7 jours.
        $this->assertSame(now()->addDays(7)->utc()->format(DATE_ATOM), $data['expires_at']);
    }

    public function test_seuil_propre_a_l_agence(): void
    {
        $data = $this->reserverChez(['booking_pending_expiry_hours' => 12]);

        $this->assertSame(now()->addHours(12)->utc()->format(DATE_ATOM), $data['response_deadline']);
    }

    public function test_seuil_superieur_a_expires_at_c_est_expires_at_qui_s_applique(): void
    {
        // 168 h = 7 jours pile : l'échéance d'`expires_at` (7 jours) n'est pas plus tardive.
        $data = $this->reserverChez(['booking_pending_expiry_hours' => 168]);

        $this->assertSame(now()->addDays(7)->utc()->format(DATE_ATOM), $data['response_deadline']);
    }

    /** TCK-3576 (P304.08) — 0 désactive l'expiration : la demande ne reçoit plus les 7 jours par défaut. */
    public function test_expiration_de_l_agence_desactivee_aucune_echeance_et_en_attente_a_j_8(): void
    {
        $data = $this->reserverChez(['booking_pending_expiry_hours' => 0]);

        $this->assertNull($data['expires_at']);
        $this->assertNull($data['response_deadline']);

        $this->travel(8)->days();
        (new ExpireBookings)->handle();
        app(BookingExpirationService::class)->expirePendingBookings();

        $this->assertSame(BookingStatus::Pending, Booking::query()->findOrFail($data['id'])->status);
    }

    public function test_expiration_de_l_agence_desactivee_une_echeance_envoyee_s_applique(): void
    {
        $echeance = now()->addDays(3);
        $data = $this->reserverChez(
            ['booking_pending_expiry_hours' => 0],
            ['expires_at' => $echeance->utc()->format('Y-m-d\TH:i:s\Z')],
        );

        $this->assertSame($echeance->utc()->format(DATE_ATOM), $data['response_deadline']);

        $this->travelTo($echeance->copy()->addMinute());
        (new ExpireBookings)->handle();

        $this->assertSame(BookingStatus::Expired, Booking::query()->findOrFail($data['id'])->status);
    }

    public function test_un_bien_sans_agence_garde_les_7_jours(): void
    {
        $data = $this->reserverChez(null, sansAgence: true);

        $this->assertSame(now()->addDays(7)->utc()->format(DATE_ATOM), $data['response_deadline']);
    }

    public function test_la_demande_publique_sans_expires_at_rend_le_seuil_de_l_agence(): void
    {
        // `/public/properties/{slug}/booking-request` crée la demande SANS `expires_at` et rend le
        // modèle tel qu'écrit : l'attribut y est absent parce que personne ne l'a posé, pas parce
        // qu'une sélection l'a omis. La garde du sparse fieldset ne doit pas l'y confondre.
        $agency = Agency::factory()->create(['settings' => ['booking_pending_expiry_hours' => 24]]);
        $property = Property::factory()->published()->create([
            'agency_id' => $agency->id,
            'contract_type' => ContractType::Rent,
            'rent_period' => RentPeriod::Daily,
            'price' => '20000',
        ]);

        $data = $this->postJson("/api/public/properties/{$property->slug}/booking-request", [
            'start_date' => now()->addDays(2)->toDateString(),
            'end_date' => now()->addDays(5)->toDateString(),
            'guests' => 1,
        ])->assertCreated()->json('data');

        $this->assertNull($data['expires_at']);
        $this->assertSame(now()->addHours(24)->utc()->format(DATE_ATOM), $data['response_deadline']);
    }

    /** @return array<string, string> */
    private static function duJourPourLeJour(): array
    {
        return ['start_date' => '2026-11-15', 'end_date' => '2026-11-16'];
    }

    /**
     * P325.04 (TCK-3761) — l'échéance d'un séjour ne dépasse pas la fin du jour d'arrivée, heure de Dakar, avec ou sans agence.
     */
    #[DataProvider('avecEtSansAgence')]
    public function test_une_demande_du_jour_pour_le_jour_expire_le_soir_meme(bool $sansAgence): void
    {
        $this->travelTo('2026-11-15 10:00:00');
        $data = $this->reserverChez(null, self::duJourPourLeJour(), $sansAgence);

        $this->assertSame('2026-11-15T23:59:59+00:00', $data['response_deadline']);
        $this->balayer('2026-11-15 23:59:00');
        $this->assertSame(BookingStatus::Pending, Booking::query()->findOrFail($data['id'])->status);
        $this->balayer('2026-11-16 00:00:00');
        $this->assertSame(BookingStatus::Expired, Booking::query()->findOrFail($data['id'])->status);
    }

    /** @return array<string, array{bool}> */
    public static function avecEtSansAgence(): array
    {
        return ['agence au seuil par défaut' => [false], 'bien sans agence' => [true]];
    }

    public function test_au_seuil_0_un_sejour_commence_n_expire_pas(): void
    {
        $this->travelTo('2026-11-15 10:00:00');
        $data = $this->reserverChez(['booking_pending_expiry_hours' => 0], self::duJourPourLeJour());

        $this->assertNull($data['response_deadline']);
        $this->balayer('2026-11-20 10:00:00');
        $this->assertSame(BookingStatus::Pending, Booking::query()->findOrFail($data['id'])->status);
    }

    /** Une candidature n'est pas un séjour : sa date d'entrée ne borne pas la réponse. */
    public function test_la_date_d_entree_d_une_candidature_ne_borne_pas_l_echeance(): void
    {
        $this->travelTo('2026-11-15 10:00:00');
        $candidature = Booking::factory()->create([
            'agency_id' => Agency::factory()->create(['settings' => null])->id, 'kind' => BookingKind::Application,
            'start_date' => '2026-11-15', 'end_date' => null, 'expires_at' => null,
        ]);

        $this->assertSame('2026-11-17 10:00:00', app(BookingExpirationService::class)->responseDeadline($candidature)?->utc()->format('Y-m-d H:i:s'));
        $this->balayer('2026-11-16 12:00:00');
        $this->assertSame(BookingStatus::Pending, $candidature->fresh()->status);
    }

    private function offreSurUnBienAVendre(?string $jusquAu): Booking
    {
        $agency = Agency::factory()->create(['settings' => null]);
        $property = Property::factory()->published()->create([
            'agency_id' => $agency->id, 'contract_type' => ContractType::Sale, 'rent_period' => null, 'price' => '95000000',
        ]);
        if ($jusquAu === null) {
            Sanctum::actingAs(User::factory()->withAgentProfile($agency)->create());
            $id = $this->postJson('/api/bookings', [
                'kind' => 'offer', 'property_id' => $property->id, 'total_amount' => 85000000,
                'customer_id' => Customer::factory()->create(['agency_id' => $agency->id])->id,
            ])->assertCreated()->json('data.id');
        } else {
            $id = $this->postJson("/api/public/properties/{$property->slug}/booking-request", [
                'offer_amount' => 85000000, 'offer_expires_at' => $jusquAu, 'terms_accepted' => true,
            ])->assertCreated()->json('data.id');
        }

        return Booking::query()->findOrFail($id);
    }

    private function balayer(string $quand): void
    {
        $this->travelTo($quand);
        app(BookingExpirationService::class)->expirePendingBookings();
        (new ExpireBookings)->handle();
    }

    /** P325.01 (TCK-3757, ADR-0110 amendé) — l'écran dit l'offre valable jusqu'au 5 décembre : le seuil de 48 h ne la ferme plus. */
    public function test_la_date_choisie_par_l_acheteur_tient_lieu_d_echeance(): void
    {
        $this->travelTo('2026-11-15 10:00:00');
        $offre = $this->offreSurUnBienAVendre('2026-12-05');
        $service = app(BookingExpirationService::class);

        $this->assertSame('2026-12-05 23:59:59', $service->responseDeadline($offre)?->utc()->format('Y-m-d H:i:s'));
        $this->balayer('2026-11-18 10:00:00');
        $this->assertSame(BookingStatus::Pending, $offre->fresh()->status);
        $this->assertFalse($service->expire($offre->fresh(), BookingExpirationService::REASON_AUTO));

        $this->balayer('2026-12-06 00:15:00');
        $this->assertSame(BookingStatus::Expired, $offre->fresh()->status);
        $this->assertSame(BookingExpirationService::REASON_DEADLINE, $offre->fresh()->expiry_reason);
    }

    public function test_une_offre_sans_date_garde_le_seuil_de_l_agence(): void
    {
        $this->travelTo('2026-11-15 10:00:00');
        $offre = $this->offreSurUnBienAVendre(null);

        $this->assertSame('2026-11-17 10:00:00', app(BookingExpirationService::class)->responseDeadline($offre)?->utc()->format('Y-m-d H:i:s'));
        $this->balayer('2026-11-17 10:15:00');
        $this->assertSame(BookingExpirationService::REASON_AUTO, $offre->fresh()->expiry_reason);
    }

    public function test_sans_agence_ni_expires_at_aucune_echeance(): void
    {
        // La demande publique (`/public/properties/{slug}/booking-request`) ne pose pas
        // `expires_at` ; sans agence, rien ne la fera expirer.
        $booking = Booking::factory()->create([
            'agency_id' => null,
            'status' => BookingStatus::Pending,
            'expires_at' => null,
        ]);

        $this->assertNull(app(BookingExpirationService::class)->responseDeadline($booking->fresh()));
    }

    public function test_une_demande_qui_n_est_plus_en_attente_n_a_plus_d_echeance(): void
    {
        $agency = Agency::factory()->create(['settings' => null]);
        foreach ([BookingStatus::Confirmed, BookingStatus::Cancelled, BookingStatus::Expired] as $statut) {
            $booking = Booking::factory()->create([
                'agency_id' => $agency->id,
                'status' => $statut,
                'expires_at' => now()->addDays(7),
            ]);

            $this->assertNull(app(BookingExpirationService::class)->responseDeadline($booking->fresh()), $statut->value);
        }
    }

    public function test_une_lecture_en_sparse_fieldset_peut_demander_l_echeance(): void
    {
        // La convention du front impose `fields[bookings]=…` à toute lecture. `expires_at` et
        // `expired_at` n'étaient pas des champs permis : la demande rendait 400, et l'échéance
        // n'était atteignable que par la réponse de création (vérificateur, 2026-09-24).
        $this->reserverChez(['booking_pending_expiry_hours' => 12]);

        $champs = implode(',', ['id', ...BookingResource::CHAMPS_DE_L_ECHEANCE]);
        $reponse = $this->getJson('/api/bookings?fields[bookings]='.$champs)->assertOk();

        $this->assertSame(now()->addHours(12)->utc()->format(DATE_ATOM), $reponse->json('data.0.response_deadline'));
        // Et les colonnes étrangères au fieldset restent hors de la réponse.
        $this->assertNull($reponse->json('data.0.reference_number'));
    }

    public function test_sous_un_sparse_fieldset_qui_omet_ses_colonnes_elle_vaut_null_plutot_qu_une_date_fausse(): void
    {
        $agency = Agency::factory()->create(['settings' => ['booking_pending_expiry_hours' => 12]]);
        $booking = Booking::factory()->create([
            'agency_id' => $agency->id,
            'status' => BookingStatus::Pending,
            'expires_at' => now()->addDays(7),
        ]);

        // Sans `agency_id` ni `created_at`, le calcul retomberait sur `expires_at` seul : 7 jours.
        $partiel = Booking::query()->select(['id', 'status', 'expires_at', 'expired_at'])->findOrFail($booking->id);

        $this->assertNull(BookingResource::make($partiel)->toArray(Request::create('/'))['response_deadline']);
    }
}
