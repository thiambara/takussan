<?php

namespace Tests\Feature\Api\Accounting;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * TCK-285 — `GET /api/agencies/{agency}/bank-statements/payment-search`.
 *
 * `PaymentSearchService` était à 0/62 lignes, ses 5 méthodes muettes, et la
 * route n'avait aucun test. C'est la liste dans laquelle un comptable choisit
 * à la main le paiement qu'il va rapprocher : y voir apparaître le paiement
 * d'une autre agence, c'est lui donner les moyens de rapprocher l'argent d'un
 * tiers — et le montant, la référence et le NOM DU PAYEUR fuitent au passage,
 * même si le rapprochement est ensuite refusé par `ReconciliationManager`.
 *
 * Le refus d'accès à la route pour une autre agence est couvert par
 * {@see BankReconciliationCrossAgencyTest} ; ici on éprouve le CONTENU rendu
 * à un appelant parfaitement légitime.
 */
class PaymentSearchTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private Agency $other;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create(['currency' => Currency::XOF]);
        $this->admin = User::factory()->create(['agency_id' => $this->agency->id]);
        $this->agency->update(['primary_admin_id' => $this->admin->id]);

        $this->other = Agency::factory()->create(['currency' => Currency::XOF]);
    }

    public function test_the_three_payment_types_are_searchable(): void
    {
        $lease = $this->leasePayment($this->agency, 'MATCH-LEASE', 15000);
        $booking = $this->bookingPayment($this->agency, 'MATCH-BOOKING', 15000);
        $invoice = $this->invoice($this->agency, 'MATCH-INVOICE', 15000);

        $body = $this->search('MATCH-');

        $this->assertEqualsCanonicalizing(
            ['lease_payment', 'booking_payment', 'invoice'],
            array_column($body, 'type'),
        );
        $this->assertEqualsCanonicalizing(
            [$lease->id, $booking->id, $invoice->id],
            array_column($body, 'id'),
        );
    }

    public function test_a_payment_of_another_agency_never_appears_in_the_results(): void
    {
        // Même référence, même montant : seule l'agence diffère. C'est le cas
        // qui fuit si un `whereHas` de portée saute.
        $mine = $this->leasePayment($this->agency, 'SHARED-REF', 15000);
        $this->leasePayment($this->other, 'SHARED-REF', 15000);
        $this->bookingPayment($this->other, 'SHARED-REF', 15000);
        $this->invoice($this->other, 'SHARED-REF', 15000);

        $body = $this->search('SHARED-REF');

        $this->assertCount(1, $body);
        $this->assertSame($mine->id, $body[0]['id']);
        $this->assertSame('lease_payment', $body[0]['type']);
    }

    /** TCK-4102 — `LIKE` de PostgreSQL distingue la casse : « loyer » ne trouvait pas « Loyer ». `%` reste un caractère. */
    public function test_la_recherche_ignore_la_casse_et_lit_les_jokers_a_la_lettre(): void
    {
        $loyer = $this->leasePayment($this->agency, 'LP-2026-9', 15000, ['notes' => 'Loyer de Médina']);
        $facture = $this->invoice($this->agency, 'FAC-2026-9', 15000);

        $this->assertSame([$loyer->id], array_column($this->search('loyer de MÉDINA'), 'id'));
        $this->assertSame([$loyer->id], array_column($this->search('lp-2026'), 'id'));
        $this->assertSame([$facture->id], array_column($this->search('fac-2026'), 'id'));
        $this->assertSame([], $this->search('LP%9'));
    }

    public function test_an_already_reconciled_payment_is_excluded(): void
    {
        // Déjà rapproché ailleurs : le proposer inviterait à un double
        // rapprochement du même encaissement.
        $this->leasePayment($this->agency, 'DONE-REF', 15000, ['bank_reconciled_at' => now()]);

        $this->assertSame([], $this->search('DONE-REF'));
    }

    public function test_the_amount_hint_filters_out_distant_amounts(): void
    {
        $exact = $this->leasePayment($this->agency, 'AMT-A', 15000);
        $this->leasePayment($this->agency, 'AMT-B', 99000);

        $body = $this->search('AMT-', 15000);

        $this->assertCount(1, $body);
        $this->assertSame($exact->id, $body[0]['id']);
    }

    public function test_an_empty_query_lists_the_agency_payments_without_leaking_others(): void
    {
        // `q=''` est un chemin distinct dans `applySearch` : le filtre de
        // texte est sauté, et il ne reste QUE la portée d'agence.
        $mine = $this->leasePayment($this->agency, 'MINE', 15000);
        $this->leasePayment($this->other, 'THEIRS', 15000);

        $body = $this->search('');

        $this->assertCount(1, $body);
        $this->assertSame($mine->id, $body[0]['id']);
    }

    // ─── Helpers ─────────────────────────────────────────────────

    /** @return array<int,array<string,mixed>> */
    public function test_la_recherche_ne_propose_que_les_factures_encaissables(): void
    {
        // TCK-724 (P25.04) — brouillon, annulée et nulle n'attendent aucun encaissement.
        $kept = [];
        foreach (InvoiceStatus::cases() as $status) {
            $invoice = $this->invoice($this->agency, 'STATUT-'.$status->value, 15000);
            $invoice->update(['status' => $status]);
            if (in_array($status, [InvoiceStatus::Sent, InvoiceStatus::Overdue, InvoiceStatus::Paid], true)) {
                $kept[] = $invoice->id;
            }
        }

        $found = collect($this->search('STATUT-'))->where('type', 'invoice')->pluck('id')->sort()->values()->all();

        $this->assertSame(collect($kept)->sort()->values()->all(), $found);
    }

    /**
     * P188.06 (TCK-1864) — `q` ou `direction` en liste rendent 422 sur le paramètre, et non 500
     * (`TypeError` sur `string $query`, « Array to string conversion » sur `direction`). Un
     * montant illisible et une direction inconnue restent servis comme avant.
     */
    public function test_q_ou_direction_en_liste_rendent_422_et_non_500(): void
    {
        $base = "/api/agencies/{$this->agency->id}/bank-statements/payment-search";
        $this->actingAs($this->admin);

        $this->getJson($base.'?q[]=abc')->assertStatus(422)->assertJsonValidationErrors(['q']);
        $this->getJson($base.'?q=abc&direction[]=credit')->assertStatus(422)->assertJsonValidationErrors(['direction']);

        $this->getJson($base.'?q=abc&amount=abc')->assertOk();
        $this->getJson($base.'?q=abc&direction=nope')->assertOk();
        // `q` vide devient `null` (ConvertEmptyStringsToNull) : la règle `nullable` le laisse passer.
        $this->getJson($base.'?q=&amount=1000')->assertOk();
    }

    /**
     * P157.01 (TCK-1917) — la recherche manuelle ne propose que les paiements de la devise de la
     * ligne (`currency`), celle que juge `ReconciliationManager::confirmMatch()` : une échéance en
     * XOF proposée à une ligne en EUR rendait 422 à la confirmation. Sans `currency`, toutes.
     */
    public function test_la_recherche_ne_propose_que_la_devise_de_la_ligne(): void
    {
        $xof = $this->leasePayment($this->agency, 'DEV-XOF', 15000);
        $eur = $this->leasePayment($this->agency, 'DEV-EUR', 15000, ['currency' => Currency::EUR]);
        $base = "/api/agencies/{$this->agency->id}/bank-statements/payment-search?q=DEV-";
        $this->actingAs($this->admin);

        $this->assertSame([$eur->id], array_column($this->getJson($base.'&currency=EUR')->assertOk()->json('data'), 'id'));
        $this->assertSame([$xof->id], array_column($this->getJson($base.'&currency=XOF')->assertOk()->json('data'), 'id'));
        $this->assertSame([], $this->getJson($base.'&currency=ABC')->assertOk()->json('data'));
        $this->assertEqualsCanonicalizing([$xof->id, $eur->id], array_column($this->getJson($base)->assertOk()->json('data'), 'id'));
        $this->getJson($base.'&currency[]=EUR')->assertStatus(422)->assertJsonValidationErrors(['currency']);
    }

    public function test_hors_de_l_agence_le_refus_precede_la_validation(): void
    {
        $intrus = User::factory()->create(['agency_id' => $this->other->id]);
        $this->other->update(['primary_admin_id' => $intrus->id]);

        $this->actingAs($intrus)
            ->getJson("/api/agencies/{$this->agency->id}/bank-statements/payment-search?q[]=abc")
            ->assertForbidden();
    }

    private function search(string $query, ?int $amount = null): array
    {
        $url = "/api/agencies/{$this->agency->id}/bank-statements/payment-search?q=".urlencode($query);
        if ($amount !== null) {
            $url .= "&amount={$amount}";
        }

        $response = $this->actingAs($this->admin)->getJson($url);
        $response->assertOk();

        return $response->json('data');
    }

    /** @param array<string,mixed> $attributes */
    private function leasePayment(Agency $agency, string $reference, int $amount, array $attributes = []): LeasePayment
    {
        $lease = Lease::factory()->create(['agency_id' => $agency->id]);

        return LeasePayment::factory()->create(array_merge([
            'lease_id' => $lease->id,
            'payer_id' => Customer::factory()->create(['agency_id' => $agency->id])->id,
            'reference_number' => $reference,
            'amount' => $amount,
            'currency' => Currency::XOF,
            'bank_reconciled_at' => null,
        ], $attributes));
    }

    private function bookingPayment(Agency $agency, string $reference, int $amount): BookingPayment
    {
        $property = Property::factory()->create(['agency_id' => $agency->id]);
        $booking = Booking::factory()->create(['property_id' => $property->id, 'agency_id' => $agency->id]);

        return BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'reference_number' => $reference,
            'amount' => $amount,
            'currency' => Currency::XOF,
            'bank_reconciled_at' => null,
        ]);
    }

    private function invoice(Agency $agency, string $reference, int $amount): Invoice
    {
        return Invoice::factory()->create([
            'agency_id' => $agency->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $agency->id])->id,
            'reference_number' => $reference,
            // TCK-724 (P25.04) — une facture brouillon n'est pas encaissable : la recherche l'écarte.
            'status' => InvoiceStatus::Sent,
            'subtotal' => $amount,
            'total_amount' => $amount,
            'currency' => Currency::XOF,
            'bank_reconciled_at' => null,
        ]);
    }
}
