<?php

namespace Tests\Feature\Api;

use App\Http\Resources\BookingResource;
use App\Models\Booking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Tests\TestCase;

/**
 * TCK-1180 (P100.02) — le contrat de `BookingResource`, clé par clé.
 *
 * Le front lisait `deposit_paid`, `deposit_date`, `completion_date`, `rejection_date` et
 * `expiration_date`, que la ressource n'a jamais émis : le badge « Acompte payé », le bloc « Expire
 * le » et trois événements de la chronologie ne s'affichaient jamais, et rien ne le voyait. Ce test
 * fige les clés EXACTES, comme `LeasePaymentResourceContractTest` ; le type `Booking` de
 * `takussan-web/src/types/booking.ts` s'aligne sur elles.
 */
class BookingResourceContractTest extends TestCase
{
    use RefreshDatabase;

    public const KEYS = [
        'id', 'reference_number', 'property_id', 'customer_id', 'agency_id', 'status',
        'total_amount', 'deposit_amount', 'currency', 'start_date', 'end_date',
        'confirmed_at', 'cancelled_at', 'expires_at', 'expired_at', 'response_deadline',
        'cancellation_by', 'cancellation_reason', 'notes', 'created_at',
        // TCK-2579 (ADR-0102) — la nature et les termes d'une offre ou d'une candidature.
        'kind', 'offer_expires_at', 'list_price_at_booking',
        // TCK-2870 (ADR-0110 § 1) — les conditions, et « à verser à l'entrée », dérivé.
        'term_months', 'renewable', 'security_deposit_months', 'security_deposit_amount',
        'advance_months_at_booking', 'agency_fee_months_at_booking', 'monthly_charges_at_booking',
        'financing', 'signature_within_days', 'conditions', 'entry_amount',
        // TCK-2892 (ADR-0110 § 1) — le nombre de voyageurs d'un séjour ; et l'origine (TCK-2874,
        // ADR-0110 § 6), servie depuis TCK-2874 sans que ce contrat l'ait reçue.
        'guests', 'source',
    ];

    /** Seulement quand `payments` est chargé (TCK-596). */
    public const KEYS_AVEC_PAIEMENTS = ['refund_status', 'booking_payments'];

    public function test_les_cles_d_une_ligne_de_liste_sont_exactement_celles_du_contrat(): void
    {
        $booking = Booking::factory()->create()->fresh();

        $row = BookingResource::make($booking)->resolve(Request::create('/'));

        $this->assertEqualsCanonicalizing(self::KEYS, array_keys($row));
    }

    public function test_avec_les_paiements_charges_la_fiche_ajoute_leurs_deux_cles(): void
    {
        $booking = Booking::factory()->create()->fresh()->load('payments');

        $row = BookingResource::make($booking)->resolve(Request::create('/'));

        $this->assertEqualsCanonicalizing([...self::KEYS, ...self::KEYS_AVEC_PAIEMENTS], array_keys($row));
    }

    /** P302.03 (TCK-3556) — un sparse fieldset qui ne lit pas la colonne l'omet, au lieu d'un `null` qui dirait « jamais expirée ». */
    public function test_sous_un_sparse_fieldset_qui_ne_la_lit_pas_expired_at_est_omise(): void
    {
        $id = Booking::factory()->create()->id;

        $sans = BookingResource::make(Booking::query()->select(['id', 'status', 'expires_at'])->findOrFail($id))->resolve(Request::create('/'));
        $avec = BookingResource::make(Booking::query()->select(['id', 'status', 'expired_at'])->findOrFail($id))->resolve(Request::create('/'));

        $this->assertArrayNotHasKey('expired_at', $sans);
        $this->assertArrayHasKey('expired_at', $avec);
    }
}
