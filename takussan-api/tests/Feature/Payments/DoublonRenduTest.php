<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\BookingPayment;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\TaskStatus;
use App\Models\Enums\UserStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Task;
use App\Services\Lease\LeaseDuplicateRefundTaskService;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\OperateursPlateforme;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * Angle 352 (ADR-0159, points 7 à 12 ; ADR-0048, amendement du 2026-12-26) — une somme payée deux fois : qui l'a encaissée, qui la
 * rend, ce qui en reste, et ce que chacun en lit.
 */
class DoublonRenduTest extends ApiTestCase
{
    use OperateursPlateforme, RefreshDatabase, SceneDePaiementEnLigne;

    private const PIECES = ['lease' => 'lease_payment', 'booking' => 'booking_payment', 'invoice' => 'invoice'];

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        $this->monterLaScene();
    }

    private function parLaPlateforme(): void
    {
        $this->integration = Integration::factory()->create([
            'agency_id' => null, 'provider' => 'wave', 'is_active' => true,
            'credentials' => ['api_key' => 'k', 'webhook_secret' => self::SECRET_WAVE],
        ]);
    }

    /** @return array{gateway: array<string,mixed>} */
    private function checkout(string $txn, int $montant, array $en = []): array
    {
        $essai = ['provider' => 'wave', 'transaction_id' => $txn, 'integration_id' => $this->integration->id, 'amount' => $montant, ...$en];

        return ['gateway' => [...$essai, 'settled_by' => PaymentGatewayService::SETTLED_MANUALLY, 'transactions' => [$essai]]];
    }

    private function loyer(array $attributs = [], string $txn = 'cs_352_loyer', array $enCheckout = []): LeasePayment
    {
        $bail = Lease::factory()->create([
            'agency_id' => $this->agency->id, 'property_id' => $this->property->id, 'landlord_id' => $this->landlord->id,
            'tenant_id' => $this->customer->id, 'status' => LeaseStatus::Active, 'currency' => 'XOF',
        ]);

        return LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payer_id' => $this->customer->id, 'amount' => 150_000, 'currency' => 'XOF',
            'status' => PaymentStatus::Paid, 'paid_at' => now()->subDay(), 'transaction_id' => $txn,
            'metadata' => $this->checkout($txn, 150_000, $enCheckout), ...$attributs,
        ]);
    }

    /** Une pièce déjà soldée ou close, et le même checkout qui aboutit après. */
    private function doublonSur(string $piece): LeasePayment|BookingPayment|Invoice
    {
        [$payable, $montant] = match ($piece) {
            'lease' => [$this->loyer(), 150_000],
            'booking' => [$this->acompte(BookingStatus::Cancelled), 30_000],
            'invoice' => [$this->facture(['status' => 'paid', 'paid_at' => now()]), 50_000],
        };
        $payable->forceFill(['metadata' => $this->checkout($payable->transaction_id, $montant)] + ($piece === 'booking' ? ['status' => PaymentStatus::Cancelled] : []))->save();
        $this->reglerParWebhook($payable->transaction_id, $montant)->assertOk();

        return $payable->refresh();
    }

    /** @return iterable<string, array{string}> */
    public static function pieces(): iterable
    {
        foreach (array_keys(self::PIECES) as $piece) {
            yield $piece => [$piece];
        }
    }

    private function gesteDeLAgence(string $piece, int $id): string
    {
        return '/api/'.str_replace('_', '-', $piece === 'invoice' ? 'invoices' : self::PIECES[$piece].'s')."/{$id}/duplicate-refunded";
    }

    // ── P352.01 — celui qui a encaissé rend ───────────────────────────────────────────────────

    #[DataProvider('pieces')]
    public function test_un_doublon_encaisse_par_l_agence_se_signale_et_se_constate_chez_elle(string $piece): void
    {
        $console = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $payable = $this->doublonSur($piece);

        $this->assertFalse($payable->metadata['gateway_duplicate_payment'][0]['by_platform']);
        $this->assertSame($this->integration->id, $payable->metadata['gateway_duplicate_payment'][0]['integration_id']);
        $this->assertSame([], self::avises(NotificationCode::PaymentDuplicatePlatform));
        $this->assertSame([$this->admin->id], AppNotification::query()->where('user_id', $this->admin->id)->where('code', 'like', 'payment.duplicate%')->pluck('user_id')->all());

        $this->actingAsWithStepUp($console);
        $this->postJson('/api/admin/payments/duplicate-refunded', ['payable_type' => self::PIECES[$piece], 'payable_id' => $payable->id])->assertStatus(409);

        $this->actingAsApi($this->admin)->postJson($this->gesteDeLAgence($piece, $payable->id))->assertOk()
            ->assertJsonPath('data.duplicate_refund_pending', false);
    }

    #[DataProvider('pieces')]
    public function test_un_doublon_encaisse_par_la_plateforme_se_signale_et_se_constate_a_la_console(string $piece): void
    {
        $console = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $this->parLaPlateforme();
        $payable = $this->doublonSur($piece);

        $this->assertTrue($payable->metadata['gateway_duplicate_payment'][0]['by_platform']);
        $this->assertSame([$console->id], self::avises(NotificationCode::PaymentDuplicatePlatform));
        $this->assertSame('/super-admin/payments?motif=duplicate_refund', AppNotification::query()->where('user_id', $console->id)->sole()->target['path']);
        $this->assertSame([$this->admin->id], self::avises(NotificationCode::PaymentDuplicateViaPlatform));
        $this->assertSame(0, Task::query()->count(), 'l\'agence n\'a rien à faire');

        $this->actingAsApi($this->admin)->postJson($this->gesteDeLAgence($piece, $payable->id))
            ->assertStatus(422)->assertJsonPath('code', self::PIECES[$piece].'.duplicate_refund_by_platform');
        $this->assertTrue(DuplicatePayments::anyRefundPending($payable->refresh()->metadata));

        $this->actingAsWithStepUp($console);
        $lue = $this->getJson('/api/admin/payments?filter[status]=duplicate_refund')->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame([self::PIECES[$piece], $payable->id, 'duplicate_refund', null], [$lue->json('data.0.type'), $lue->json('data.0.id'), $lue->json('data.0.reason'), $lue->json('data.0.days_late')]);
        $this->assertEquals(['lease' => 150_000, 'booking' => 30_000, 'invoice' => 50_000][$piece], $lue->json('data.0.amount'));
        $this->getJson('/api/admin/payments/summary')->assertOk()->assertJsonPath('data.totals.last_7_days.duplicate_refund.count', 1);

        $this->postJson('/api/admin/payments/duplicate-refunded', ['payable_type' => self::PIECES[$piece], 'payable_id' => $payable->id])
            ->assertOk()->assertJsonPath('data.duplicate_refund_pending', false);
        $this->assertSame(0, Payout::query()->count(), 'l\'agence n\'a rien déboursé');
        $this->getJson('/api/admin/payments?filter[status]=duplicate_refund')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_la_console_ne_constate_qu_apres_un_second_facteur_et_l_agence_n_y_entre_pas(): void
    {
        $this->parLaPlateforme();
        $corps = ['payable_type' => 'lease_payment', 'payable_id' => $this->doublonSur('lease')->id];

        $this->actingAsApi($this->admin)->postJson('/api/admin/payments/duplicate-refunded', $corps)->assertForbidden();
        $this->actingAsApi($this->operateur(PlatformProfileLevel::SuperAdmin))->postJson('/api/admin/payments/duplicate-refunded', $corps)
            ->assertForbidden()->assertJsonPath('code', 'two_factor_step_up_required');
    }

    // ── P352.05, second point — une agence sans personne pour rendre ───────────────────────────

    public function test_l_agence_sans_administrateur_joignable_laisse_l_avis_a_la_console(): void
    {
        $console = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $this->admin->forceFill(['status' => UserStatus::Blocked])->save();

        $this->doublonSur('lease');

        $avis = AppNotification::query()->where('code', NotificationCode::PaymentDuplicateAgencyUnstaffed->value)->sole();
        $this->assertSame([$console->id, '/super-admin/agencies/'.$this->agency->id], [(int) $avis->user_id, $avis->target['path']]);
        $this->assertStringContainsString($this->agency->name, $avis->body);
        $this->assertSame([], self::avises(NotificationCode::PaymentDuplicate));
    }

    // ── P352.02 — le loyer payé reste payé ────────────────────────────────────────────────────

    /** Un règlement de 157 500 (loyer et pénalité) arrivé après que la pénalité a été réglée à l'agence. */
    private function penaliteEnDouble(): LeasePayment
    {
        $loyer = $this->loyer([
            'status' => PaymentStatus::Late, 'paid_at' => null, 'late_fee_amount' => 7_500, 'late_fee_applied_at' => now()->subDays(3),
            'late_fee_paid_at' => now()->subDay(),
        ], enCheckout: ['amount' => 157_500, 'late_fee_included' => true, 'late_fee_amount' => 7_500]);
        $metadata = $loyer->metadata;
        unset($metadata['gateway']['settled_by']);
        $loyer->forceFill(['metadata' => $metadata])->save();
        $this->reglerParWebhook('cs_352_loyer', 157_500)->assertOk();

        return $loyer->refresh();
    }

    public function test_la_penalite_en_double_rendue_laisse_le_loyer_paye(): void
    {
        $loyer = $this->penaliteEnDouble();
        $this->assertSame([PaymentStatus::Paid, 7_500.0], [$loyer->status, DuplicatePayments::totalARendre($loyer->metadata)]);

        $this->rembourserParLeFournisseur($loyer, 7_500);

        $loyer->refresh();
        $this->assertSame(PaymentStatus::Paid, $loyer->status);
        $this->assertEquals([0.0, 0.0], [(float) $loyer->refund_amount, (float) $loyer->late_fee_refund_amount], 'ni le loyer ni la pénalité ne sont rendus');
        $this->assertFalse(DuplicatePayments::anyRefundPending($loyer->metadata));
        $this->actingAsApi($this->admin)->postJson($this->gesteDeLAgence('lease', $loyer->id))
            ->assertStatus(409)->assertJsonPath('code', 'lease_payment.no_duplicate_to_refund');

        $avis = AppNotification::query()->where('code', NotificationCode::PaymentDuplicateRefunded->value)->sole();
        $this->assertSame($this->client->id, (int) $avis->user_id);
        $this->assertEquals(7_500, $avis->params['amount']['amount']);
        $this->assertSame([], self::avises(NotificationCode::LeasePaymentRefunded));
        $this->assertSame([], self::avises(NotificationCode::LeasePaymentRefundedLandlord));
    }

    public function test_le_reglement_entier_rendu_rend_le_loyer_et_garde_la_penalite_en_especes(): void
    {
        $loyer = $this->penaliteEnDouble();

        $this->rembourserParLeFournisseur($loyer, 157_500);

        $loyer->refresh();
        $this->assertSame(PaymentStatus::Refunded, $loyer->status);
        $this->assertNotNull($loyer->late_fee_paid_at);
        $this->assertEquals([150_000.0, 0.0], [(float) $loyer->refund_amount, (float) $loyer->late_fee_refund_amount]);
        $this->assertFalse(DuplicatePayments::anyRefundPending($loyer->metadata));
        $this->assertEquals(157_500, Payout::query()->sole()->net_amount, 'un seul débit au relevé, un seul constaté');
    }

    // ── P352.07 — ce qui reste à rendre, et la tâche ──────────────────────────────────────────

    public function test_un_remboursement_partiel_laisse_le_reste_et_une_seule_tache(): void
    {
        $loyer = $this->doublonSur('lease');
        $tache = Task::query()->where('metadata->kind', LeaseDuplicateRefundTaskService::KIND)->sole();
        $this->assertSame(TaskStatus::Open, $tache->status);
        $this->reglerParWebhook($loyer->transaction_id, 150_000)->assertOk();
        $this->assertSame(1, Task::query()->count(), 'le rejeu du webhook n\'ajoute rien');
        $this->assertCount(1, $loyer->refresh()->metadata['gateway_duplicate_payment']);

        $this->rembourserParLeFournisseur($loyer, 50_000);
        $this->assertSame(100_000.0, DuplicatePayments::totalARendre($loyer->refresh()->metadata));
        $this->assertSame(TaskStatus::Open, $tache->refresh()->status);
        $this->actingAsApi($this->client)->getJson("/api/leases/{$loyer->lease_id}/payments")->assertOk()
            ->assertJsonPath('data.0.duplicate_refund_amount', 100_000)->assertJsonPath('data.0.duplicate_refund_pending', true);

        $this->rembourserParLeFournisseur($loyer, 100_000);
        $this->assertFalse(DuplicatePayments::anyRefundPending($loyer->refresh()->metadata));
        $this->assertSame(TaskStatus::Done, $tache->refresh()->status);
        $this->assertSame(PaymentStatus::Paid, $loyer->status);
        $this->assertEquals([50_000, 100_000], Payout::query()->orderBy('id')->pluck('net_amount')->map(fn ($m) => (int) $m)->all());
    }

    // ── P352.04 — ce que l'agence rend au geste s'écrit dans son relevé ───────────────────────

    #[DataProvider('pieces')]
    public function test_le_geste_de_l_agence_ecrit_un_reversement_constate_de_la_somme_rendue(string $piece): void
    {
        $payable = $this->doublonSur($piece);
        if ($piece === 'invoice') {
            $payable->forceFill(['invoiceable_type' => Lease::class, 'invoiceable_id' => $this->loyer(txn: 'cs_352_autre')->lease_id])->save();
        }

        $this->actingAsApi($this->admin)->postJson($this->gesteDeLAgence($piece, $payable->id))->assertOk();

        $constate = Payout::query()->sole();
        $this->assertEquals(['lease' => 150_000, 'booking' => 30_000, 'invoice' => 50_000][$piece], $constate->net_amount);
        $this->assertSame([$payable::class, (int) $payable->id], [$constate->refunded_payment_type, (int) $constate->refunded_payment_id]);
        $this->postJson($this->gesteDeLAgence($piece, $payable->id))->assertStatus(409);
        $this->assertSame(1, Payout::query()->count());
    }

    public function test_le_locataire_sans_compte_apprend_aussi_son_remboursement(): void
    {
        $this->customer->forceFill(['user_id' => null, 'phone' => '+221770000352'])->save();
        $loyer = $this->doublonSur('lease');

        $this->assertSame(1, $this->rembourserParLeFournisseur($loyer, 150_000));
        $this->assertFalse(DuplicatePayments::anyRefundPending($loyer->refresh()->metadata));
    }
}
