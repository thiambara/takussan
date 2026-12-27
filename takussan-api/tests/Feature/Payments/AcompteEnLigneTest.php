<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\TaskStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\Task;
use App\Services\Admin\PaymentSupervisionService;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Model\BookingService;
use App\Services\Payout\PayoutCalculator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\FakeWave;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * TCK-4049 (angle 353, ADR-0160) — un acompte payé en ligne : l'échec tient à l'essai, le dû à la réservation.
 */
class AcompteEnLigneTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    private FakeWave $wave;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        $this->monterLaScene();
        $this->wave = FakeWave::install('cs_');
        Integration::factory()->create([
            'agency_id' => $this->agency->id, 'provider' => 'orange_money', 'is_active' => true,
            'credentials' => ['client_id' => 'c', 'client_secret' => 's', 'merchant_key' => 'm', 'webhook_secret' => 'w'],
        ]);
        Http::fake([
            'api.orange.com/oauth/*' => Http::response(['access_token' => 't', 'expires_in' => 3600]),
            'api.orange.com/*' => Http::response(['pay_token' => 'om_1', 'payment_url' => 'https://om.test/1', 'notif_token' => 'n']),
        ]);
        Sanctum::actingAs($this->client);
    }

    private function ligne(array $reservation = []): BookingPayment
    {
        $ligne = $this->acompte(BookingStatus::Confirmed, $reservation);
        $ligne->forceFill(['transaction_id' => null, 'metadata' => null])->saveQuietly();

        return $ligne;
    }

    private function ouvrir(BookingPayment|LeasePayment|Invoice $payable, string $provider = 'wave'): TestResponse
    {
        $type = match (true) {
            $payable instanceof BookingPayment => 'booking-payments',
            $payable instanceof Invoice => 'invoices',
            default => 'lease-payments',
        };

        return $this->postJson("/api/{$type}/{$payable->id}/initiate", ['provider' => $provider]);
    }

    private function echouer(string $txn): void
    {
        $this->evenementWave('checkout.session.payment_failed', $txn);
    }

    private function encaisser(Booking $booking, int $montant, array $en = []): TestResponse
    {
        Sanctum::actingAs($this->admin);
        $reponse = $this->postJson("/api/bookings/{$booking->id}/payments", ['amount' => $montant, 'payment_type' => 'advance', 'payment_method' => 'cash', ...$en]);
        Sanctum::actingAs($this->client);

        return $reponse;
    }

    private function demander(Booking $booking): TestResponse
    {
        return $this->postJson("/api/bookings/{$booking->id}/payments", ['status' => 'pending']);
    }

    private function reversable(): float
    {
        return (float) app(PayoutCalculator::class)->bookingPayments($this->agency->id, $this->landlord->id)->sum('booking_payments.amount');
    }

    private function taches(Booking $booking): int
    {
        return Task::query()->where('taskable_id', $booking->id)->where('metadata->kind', BookingRefundTaskService::KIND)->count();
    }

    // ── P353.01 : l'échec s'écrit sur le checkout ──────────────────────────────────────────────

    public function test_l_echec_du_checkout_courant_laisse_l_acompte_en_attente_et_se_dit_a_la_verification(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->echouer('cs_1');

        $this->assertSame(PaymentStatus::Pending, $ligne->refresh()->status);
        $this->postJson("/api/booking-payments/{$ligne->id}/verify")->assertOk()
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.attempt_failed', true);
        $this->assertSame([], self::avises(NotificationCode::PaymentDuplicate));
    }

    public function test_l_echec_d_un_ancien_checkout_ne_dit_rien_du_nouveau(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->travel(31)->minutes();
        $this->ouvrir($ligne)->assertOk();
        $this->echouer('cs_1');

        $this->postJson("/api/booking-payments/{$ligne->id}/verify")->assertOk()
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.attempt_failed', false);
        $this->assertNotNull($ligne->refresh()->metadata['gateway']['transactions'][0]['failed_at'] ?? null);
    }

    public function test_un_nouvel_essai_apres_un_echec_n_est_plus_dit_non_abouti(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->echouer('cs_1');
        $this->travel(31)->minutes();
        $this->ouvrir($ligne)->assertOk();

        $this->postJson("/api/booking-payments/{$ligne->id}/verify")->assertJsonPath('data.attempt_failed', false);
        $this->reglerParWebhook('cs_2', 30_000)->assertOk();
        $this->assertSame(PaymentStatus::Paid, $ligne->refresh()->status);
    }

    // ── P353.02 : une seule ligne ouverte par nature ───────────────────────────────────────────

    public function test_la_demande_du_client_reprend_la_ligne_ouverte_de_meme_nature(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->echouer('cs_1');

        $this->demander($ligne->booking)->assertSuccessful()->assertJsonPath('data.id', $ligne->id);
        $this->demander($ligne->booking)->assertSuccessful()->assertJsonPath('data.id', $ligne->id);
        $this->assertSame(1, $ligne->booking->payments()->count());
    }

    public function test_une_fois_l_acompte_paye_le_solde_a_sa_propre_ligne_et_la_caution_reste_a_part(): void
    {
        $ligne = $this->ligne();
        $caution = BookingPayment::factory()->create(['booking_id' => $ligne->booking_id, 'amount' => 50_000, 'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending, 'paid_at' => null, 'payment_type' => BookingPaymentType::SecurityDeposit]);
        $ligne->update(['status' => PaymentStatus::Paid, 'paid_at' => now()]);

        $solde = $this->demander($ligne->booking)->assertCreated()->json('data');
        $this->assertSame('advance', $solde['payment_type']);
        $this->assertEquals(70_000, $solde['amount']);
        $this->assertNotContains($solde['id'], [$ligne->id, $caution->id]);

        // Un encaissement à la main a réduit le dû : la ligne reprise ne demande pas plus.
        $this->encaisser($ligne->booking, 20_000)->assertCreated();
        $this->demander($ligne->booking)->assertJsonPath('data.id', $solde['id'])->assertJsonPath('data.amount', 50_000);
    }

    // ── P353.03 : encaisser à la main pendant un paiement en ligne ─────────────────────────────

    public function test_un_encaissement_a_la_main_est_refuse_tant_qu_un_paiement_en_ligne_est_ouvert(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();

        $this->encaisser($ligne->booking, 100_000)->assertStatus(409)
            ->assertJsonPath('code', 'payment.checkout_in_progress')->assertJsonPath('checkout.amount', 30_000);
        $this->encaisser($ligne->booking, 100_000, ['override_open_checkout' => true])->assertStatus(422);
        $this->encaisser($ligne->booking, 100_000, ['override_open_checkout' => true, 'override_reason' => 'Espèces reçues au guichet'])->assertCreated();

        $this->assertSame('Espèces reçues au guichet', $ligne->refresh()->metadata['gateway']['superseded_reason']);
        $this->assertDatabaseHas('activity_log', ['event' => 'open_checkout_overridden', 'subject_id' => $ligne->id]);
    }

    public function test_un_sejour_deja_solde_fait_du_paiement_en_ligne_un_doublon_entier(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->encaisser($ligne->booking, 100_000, ['override_open_checkout' => true, 'override_reason' => 'Guichet'])->assertCreated();
        $this->reglerParWebhook('cs_1', 30_000)->assertOk();

        $ligne->refresh();
        $this->assertSame(PaymentStatus::Cancelled, $ligne->status);
        $this->assertEquals(30_000, $ligne->metadata['gateway_duplicate_payment'][0]['amount']);
        $this->assertSame(100_000.0, $this->reversable());
        $this->assertSame(1, $this->taches($ligne->booking));
        $this->assertSame([$this->admin->id], self::avises(NotificationCode::PaymentDuplicateBookingOverpaid));
        $this->postJson("/api/booking-payments/{$ligne->id}/verify")->assertJsonPath('data.refund_pending', true)
            ->assertJsonPath('data.already_settled', true);

        // Rejoué par une vérification forcée : ni second doublon, ni seconde tâche.
        $this->wave->reglerALaVerification();
        $this->postJson("/api/booking-payments/{$ligne->id}/verify")->assertOk();
        $this->assertCount(1, $ligne->refresh()->metadata['gateway_duplicate_payment']);
        $this->assertSame(1, $this->taches($ligne->booking));
    }

    public function test_la_seule_part_en_trop_est_a_rendre_et_son_remboursement_ferme_la_tache(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->encaisser($ligne->booking, 80_000, ['override_open_checkout' => true, 'override_reason' => 'Guichet'])->assertCreated();
        $this->reglerParWebhook('cs_1', 30_000)->assertOk();

        $ligne->refresh();
        $this->assertSame(PaymentStatus::Paid, $ligne->status);
        $this->assertSame('20000.00', (string) $ligne->amount);
        $this->assertSame('excess', $ligne->metadata['gateway_duplicate_payment'][0]['kind']);
        $this->assertEquals(10_000, $ligne->metadata['gateway_duplicate_payment'][0]['amount']);
        $this->assertSame(100_000.0, $this->reversable());
        $this->postJson("/api/booking-payments/{$ligne->id}/verify")->assertJsonPath('data.refund_pending', false)
            ->assertJsonPath('data.excess_refund_pending', true);

        $this->rembourserParLeFournisseur($ligne, 10_000);
        $this->assertNull($ligne->refresh()->refund_amount);
        $this->assertSame(PaymentStatus::Paid, $ligne->status);
        $this->assertNotNull($ligne->metadata['gateway_duplicate_payment'][0]['refunded_at'] ?? null);
        $this->assertSame(TaskStatus::Done, app(BookingRefundTaskService::class)->taskFor($ligne->booking)->status);
    }

    // ── P353.04 : le dû se juge sur la réservation ─────────────────────────────────────────────

    public function test_un_sejour_solde_ne_se_paie_plus_en_ligne_mais_sa_caution_oui(): void
    {
        $ligne = $this->ligne();
        $caution = BookingPayment::factory()->create(['booking_id' => $ligne->booking_id, 'amount' => 50_000, 'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending, 'paid_at' => null, 'payment_type' => BookingPaymentType::SecurityDeposit]);

        // Il reste 20 000 dus : l'acompte de 30 000 n'en demande pas plus.
        $this->encaisser($ligne->booking, 80_000)->assertCreated();
        $this->ouvrir($ligne)->assertOk();
        $this->assertSame(20_000, $this->wave->checkouts[0]['amount']);

        $this->encaisser($ligne->booking, 20_000, ['override_open_checkout' => true, 'override_reason' => 'Guichet'])->assertCreated();
        $this->travel(31)->minutes();
        $this->ouvrir($ligne)->assertStatus(409)->assertJsonPath('code', 'payment.not_payable');
        $aptitudes = collect($this->getJson("/api/bookings/{$ligne->booking_id}")->assertOk()->json('data.booking_payments'))->pluck('abilities.pay', 'id');
        $this->assertFalse($aptitudes[$ligne->id]);
        $this->assertTrue($aptitudes[$caution->id]);
        $this->ouvrir($caution)->assertOk();
    }

    // ── P353.05 : une réservation fermée ferme aussi ses échecs ────────────────────────────────

    public function test_un_ancien_echec_paye_apres_l_annulation_est_a_rendre(): void
    {
        $ligne = $this->acompte();
        $ligne->update(['status' => PaymentStatus::Failed]);
        app(BookingService::class)->cancel($ligne->booking, $this->admin);
        $this->assertSame(PaymentStatus::Cancelled, $ligne->refresh()->status);

        $this->reglerParWebhook($ligne->transaction_id, 30_000)->assertOk();
        $this->assertSame(PaymentStatus::Cancelled, $ligne->refresh()->status);
        $this->assertSame(1, $this->taches($ligne->booking));
        $this->assertSame(0.0, $this->reversable());
    }

    // ── P353.06 : changer de fournisseur après un échec ────────────────────────────────────────

    public function test_apres_un_echec_le_meme_fournisseur_rend_sa_session_et_un_autre_la_ferme_d_abord(): void
    {
        foreach ([$this->ligne(), $this->factureNeuve()] as $payable) {
            $n = $this->wave->appels + 1;
            $this->ouvrir($payable)->assertOk();
            $this->echouer("cs_{$n}");
            $this->ouvrir($payable)->assertOk()->assertJsonPath('data.transaction_id', "cs_{$n}");
            $type = $payable instanceof Invoice ? 'invoices' : 'booking-payments';
            $this->postJson("/api/{$type}/{$payable->id}/verify")->assertJsonPath('data.attempt_failed', false);

            $this->echouerEncore($payable);
            $this->ouvrir($payable, 'orange_money')->assertOk()->assertJsonPath('data.provider', 'orange_money');
            $this->assertContains("cs_{$n}", $this->wave->expirations);
            $this->assertSame($n, $this->wave->appels);
        }
    }

    public function test_une_session_que_le_fournisseur_ne_ferme_pas_garde_le_409(): void
    {
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->echouer('cs_1');
        $this->wave->refuserLExpiration();

        $this->ouvrir($ligne, 'orange_money')->assertStatus(409)
            ->assertJsonPath('code', 'payment.failed_checkout_still_open')->assertJsonPath('checkout.provider', 'wave');
        $this->assertSame('cs_1', $ligne->refresh()->transaction_id);
        // La réservation du second essai est rendue : le premier se reprend.
        $this->ouvrir($ligne)->assertOk()->assertJsonPath('data.transaction_id', 'cs_1');
    }

    // ── P353.07 : la file de la console ────────────────────────────────────────────────────────

    public function test_la_console_date_l_echec_et_oublie_un_acompte_paye_depuis(): void
    {
        $file = fn (): array => app(PaymentSupervisionService::class)->failedQueue(now()->subDay(), now()->addMinute());
        $ligne = $this->ligne();
        $this->ouvrir($ligne)->assertOk();
        $this->echouer('cs_1');
        $avant = $file();
        $this->assertSame(1, $avant['count']);

        $this->travel(5)->minutes();
        $ligne->refresh()->update(['notes' => 'Rappelé']);
        $this->assertSame($avant['oldest_at'], $file()['oldest_at']);

        BookingPayment::factory()->create(['booking_id' => $ligne->booking_id, 'amount' => 30_000, 'currency' => Currency::XOF,
            'status' => PaymentStatus::Paid, 'paid_at' => now(), 'payment_type' => BookingPaymentType::Deposit]);
        $this->assertSame(0, $file()['count']);
    }

    // ── Reprise des données ────────────────────────────────────────────────────────────────────

    public function test_la_reprise_annule_ou_rouvre_les_acomptes_en_echec(): void
    {
        $echec = function (BookingStatus $statut, ?PaymentStatus $autre = null): BookingPayment {
            $ligne = $this->acompte($statut, txn: 'cs_'.uniqid());
            if ($autre !== null) {
                BookingPayment::factory()->create(['booking_id' => $ligne->booking_id, 'status' => $autre, 'payment_type' => BookingPaymentType::Deposit]);
            }
            $ligne->update(['status' => PaymentStatus::Failed]);

            return $ligne;
        };
        $fermee = $echec(BookingStatus::Cancelled);
        $remplacee = $echec(BookingStatus::Confirmed, PaymentStatus::Paid);
        $attendue = $echec(BookingStatus::Confirmed, PaymentStatus::Pending);
        $seule = $echec(BookingStatus::Confirmed);
        $autreNature = $echec(BookingStatus::Confirmed);
        BookingPayment::factory()->create(['booking_id' => $autreNature->booking_id, 'status' => PaymentStatus::Paid, 'payment_type' => BookingPaymentType::SecurityDeposit]);

        $migration = require database_path('migrations/2026_12_27_353010_reopen_or_cancel_failed_booking_payments.php');
        $migration->up();

        foreach ([[$fermee, 'cancelled'], [$remplacee, 'cancelled'], [$attendue, 'cancelled'], [$seule, 'pending'], [$autreNature, 'pending']] as $i => [$ligne, $attendu]) {
            $this->assertSame($attendu, $ligne->refresh()->status->value, "cas {$i}");
            $this->assertNotNull($ligne->metadata['gateway']['last_failed_at'] ?? null);
            $this->assertSame('wave', $ligne->metadata['gateway']['provider']);
        }
        $this->assertSame(0, BookingPayment::query()->where('status', 'failed')->count());

        $migration->down();
        $this->assertSame(PaymentStatus::Failed, $seule->refresh()->status);
    }

    private function factureNeuve(): Invoice
    {
        $facture = $this->facture();
        $facture->forceFill(['transaction_id' => null, 'metadata' => null])->saveQuietly();

        return $facture;
    }

    /** Un second échec de la même session : le webhook est dédupliqué, la vérification le rapporte. */
    private function echouerEncore(BookingPayment|Invoice $payable): void
    {
        $this->travel(1)->minutes();
        $this->wave->statutALaVerification = 'cancelled';
        $type = $payable instanceof Invoice ? 'invoices' : 'booking-payments';
        $this->postJson("/api/{$type}/{$payable->id}/verify")->assertOk()->assertJsonPath('data.attempt_failed', true);
        $this->wave->statutALaVerification = 'processing';
    }
}
