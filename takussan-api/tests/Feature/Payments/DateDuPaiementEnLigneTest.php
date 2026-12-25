<?php

namespace Tests\Feature\Payments;

use App\Models\Agency;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\LeasePaymentLink;
use App\Models\Payout;
use App\Models\User;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Dashboard\PortfolioScope;
use App\Services\Owners\ResumeDuLundi;
use App\Services\Payments\PaymentDates;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\PayoutCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\Support\FakeWave;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * ADR-0039, amendement du 2026-12-25 (TCK-3735, P315.01, P315.02, P315.05, P315.06) — la date d'un paiement en ligne et d'un
 * remboursement ({@see PaymentDates}) : l'heure du fournisseur si elle tombe entre l'ouverture du paiement et maintenant,
 * sinon celle de la première réception ; l'heure de traitement est gardée à part.
 */
class DateDuPaiementEnLigneTest extends TestCase
{
    use LeaseDueFixture, RefreshDatabase;

    private FakeWave $wave;

    private static bool $panne = false;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        self::$panne = false;
        LeasePayment::updating(fn () => self::$panne ? throw new RuntimeException('panne') : null);
        $this->travelTo('2026-12-01 10:00:00');
        $this->wave = $this->fakeWave();
    }

    /**
     * Un loyer de 150 000 sans pénalité, dont le checkout `spy_txn_1` est ouvert maintenant.
     *
     * @param  array<string, mixed>  $payment
     * @return array{agency: Agency, lease: Lease, payment: LeasePayment, tenant: User, agent: User}
     */
    private function checkoutOuvert(array $payment = [], ?array $settings = null): array
    {
        $bail = $this->leaseDue($settings, $payment + [
            'status' => PaymentStatus::Pending, 'due_date' => '2026-12-01', 'late_fee_amount' => null, 'late_fee_applied_at' => null,
        ]);
        $this->postJsonAs($bail['tenant'], "/api/lease-payments/{$bail['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();

        return $bail;
    }

    /** @param  array<string, mixed>  $corps */
    private function postJsonAs(User $user, string $url, array $corps = []): TestResponse
    {
        $reponse = $this->actingAs($user, 'sanctum')->postJson($url, $corps);
        $this->app['auth']->forgetGuards();

        return $reponse;
    }

    private function rejouer(IntegrationWebhookLog $ligne): void
    {
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$ligne->id}/replay")->assertOk()->assertJsonPath('data.status', 'processed');
        $this->app['auth']->forgetGuards();
    }

    private function dates(LeasePayment $payment): array
    {
        $payment = $payment->fresh();

        return [$payment->paid_at?->toDateTimeString(), $payment->marked_paid_at?->toDateTimeString()];
    }

    /** P315.01 — l'heure de Wave dans ses bornes ; absente, illisible, future ou antérieure à l'ouverture : la réception. */
    #[TestWith(['2026-12-01T10:02:00Z', '2026-12-01 10:02:00'], 'valide')]
    #[TestWith(['2026-12-01T12:02:00+02:00', '2026-12-01 10:02:00'], 'autre fuseau')]
    #[TestWith([null, '2026-12-04 08:00:00'], 'absente')]
    #[TestWith(['yesterday', '2026-12-04 08:00:00'], 'illisible')]
    #[TestWith(['2026-13-45T10:02:00Z', '2026-12-04 08:00:00'], 'impossible')]
    #[TestWith(['2026-12-04T08:00:01Z', '2026-12-04 08:00:00'], 'future')]
    #[TestWith(['2026-12-01T09:59:59Z', '2026-12-04 08:00:00'], 'antérieure à l\'ouverture')]
    public function test_un_webhook_date_le_loyer_de_l_heure_du_fournisseur_ou_de_sa_reception(?string $quand, string $attendu): void
    {
        $payment = $this->checkoutOuvert()['payment'];

        $this->travelTo('2026-12-04 08:00:00');
        $this->waveWebhook('spy_txn_1', 150_000, whenCompleted: $quand)->assertOk();

        $this->assertSame([$attendu, '2026-12-04 08:00:00'], $this->dates($payment));
    }

    /** P315.01 — la vérification lit la même heure ; le lien et le résumé du lundi suivent l'heure de traitement. */
    public function test_une_verification_tardive_garde_la_date_du_paiement_le_lien_et_le_resume(): void
    {
        $bail = $this->checkoutOuvert();
        $lien = $this->postJsonAs($bail['agent'], "/api/lease-payments/{$bail['payment']->id}/payment-link")->assertOk()->json('data.url');
        $jeton = basename((string) parse_url($lien, PHP_URL_PATH));
        LeasePaymentLink::query()->update(['expires_at' => '2027-06-01 00:00:00']);

        $this->travelTo('2027-01-13 11:00:00');
        $this->wave->regleeLe('2026-12-01T10:02:00Z');
        $this->postJsonAs($bail['tenant'], "/api/lease-payments/{$bail['payment']->id}/verify")->assertOk();

        $this->assertSame(['2026-12-01 10:02:00', '2027-01-13 11:00:00'], $this->dates($bail['payment']));
        $this->getJson("/api/pay/{$jeton}")->assertOk()->assertJsonPath('data.receipt_available', true);

        $lundi = CarbonImmutable::parse('2027-01-11', ResumeDuLundi::TIMEZONE);
        $resume = app(ResumeDuLundi::class);
        $vide = $resume->contenu([$bail['lease']->property_id], $lundi->subWeek(), $lundi);
        $this->assertNotEquals($vide, $resume->contenu([$bail['lease']->property_id], $lundi, $lundi->addWeek()));
    }

    /** P315.01 — un rejeu tardif, ou le nouvel essai du fournisseur, sans heure : la première réception. */
    #[TestWith([true], 'rejeu')]
    #[TestWith([false], 'nouvel essai')]
    public function test_un_paiement_tombe_en_erreur_porte_l_heure_de_sa_premiere_reception(bool $rejeu): void
    {
        $payment = $this->checkoutOuvert()['payment'];
        $this->travelTo('2026-12-01 10:03:00');
        self::$panne = true;
        $this->waveWebhook('spy_txn_1', 150_000)->assertStatus(500);
        self::$panne = false;

        $this->travelTo('2026-12-04 08:00:00');
        $rejeu ? $this->rejouer(IntegrationWebhookLog::query()->sole()) : $this->waveWebhook('spy_txn_1', 150_000)->assertOk();

        $this->assertSame(['2026-12-01 10:03:00', '2026-12-04 08:00:00'], $this->dates($payment));
    }

    /** Une réception refusée ne date rien (n'importe qui l'enverrait), ni celle d'une autre agence (ADR-0046). */
    #[TestWith([false, true], 'non authentifiée')]
    #[TestWith([true, false], 'autre agence')]
    public function test_une_reception_etrangere_ne_compte_pas_comme_premiere(bool $authentifiee, bool $memeAgence): void
    {
        $bail = $this->checkoutOuvert();
        $this->travelTo('2026-12-02 08:00:00');
        IntegrationWebhookLog::query()->create([
            'channel' => 'payment', 'provider' => 'wave', 'direction' => 'incoming', 'status' => $authentifiee ? 'failed' : 'rejected',
            'external_id' => 'spy_txn_1', 'event_type' => 'paid', 'payload' => [], 'authenticated_at' => $authentifiee ? now() : null,
            'agency_id' => $memeAgence ? $bail['agency']->id : Agency::factory()->create()->id,
        ]);

        $this->travelTo('2026-12-04 08:00:00');
        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();

        $this->assertSame('2026-12-04 08:00:00', $this->dates($bail['payment'])[0]);
    }

    /** Les paiements déjà datés ne changent pas. */
    public function test_une_verification_ne_redate_pas_un_loyer_deja_solde(): void
    {
        $bail = $this->checkoutOuvert();
        $this->travelTo('2026-12-02 08:00:00');
        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();
        $avant = $this->dates($bail['payment']);

        $this->travelTo('2026-12-10 08:00:00');
        $this->wave->regleeLe('2026-12-01T10:02:00Z');
        app(PaymentGatewayService::class)->verify($bail['payment']->fresh());

        $this->assertSame($avant, $this->dates($bail['payment']));
    }

    /** P315.01 — la pénalité payée seule suit la même règle, et son lien reste lisible depuis le traitement. */
    public function test_la_penalite_payee_seule_porte_la_meme_date(): void
    {
        $bail = $this->leaseDue(['late_fee_online_collection' => true], ['status' => PaymentStatus::Paid, 'paid_at' => '2026-11-25 09:00:00']);
        $lien = $this->postJsonAs($bail['agent'], "/api/lease-payments/{$bail['payment']->id}/payment-link")->assertOk()->json('data.url');
        $jeton = basename((string) parse_url($lien, PHP_URL_PATH));
        LeasePaymentLink::query()->update(['expires_at' => '2027-06-01 00:00:00']);
        $this->postJson("/api/pay/{$jeton}/initiate", ['provider' => 'wave'])->assertOk();

        $this->travelTo('2027-01-13 11:00:00');
        $this->waveWebhook('spy_txn_1', 7_500, whenCompleted: '2026-12-01T10:02:00Z')->assertOk();

        $this->assertSame('2026-12-01 10:02:00', $bail['payment']->fresh()->late_fee_paid_at?->toDateTimeString());
        $this->assertSame('2026-11-25 09:00:00', $this->dates($bail['payment'])[0]);
        $this->getJson("/api/pay/{$jeton}")->assertOk();
        $this->travelTo('2027-02-13 11:00:00');
        $this->getJson("/api/pay/{$jeton}")->assertStatus(410);
    }

    /** P315.02 — payé le dernier soir, confirmé après minuit : le mois du paiement, hors des impayés, au taux du traitement. */
    public function test_un_loyer_paye_le_dernier_soir_et_confirme_apres_minuit_reste_dans_son_mois(): void
    {
        $this->travelTo('2026-11-30 23:50:00');
        $bail = $this->checkoutOuvert(['due_date' => '2026-11-05']);
        $bail['agency']->update(['commission_rate' => 15]);

        $this->travelTo('2026-12-01 00:04:00');
        $this->waveWebhook('spy_txn_1', 150_000, whenCompleted: '2026-11-30T23:55:00Z')->assertOk();

        $this->travelTo('2026-12-02 09:00:00');
        $encaisse = fn (string $mois): float => (float) app(PayoutCalculator::class)->leasePayments(
            $bail['agency']->id, $bail['lease']->landlord_id,
            CarbonImmutable::parse($mois)->startOfMonth(), CarbonImmutable::parse($mois)->endOfMonth(),
        )->get()->sum('amount');
        $this->assertSame([150_000.0, 0.0], [$encaisse('2026-11-01'), $encaisse('2026-12-01')]);

        $novembre = CarbonImmutable::parse('2026-11-01');
        $impayes = app(PortfolioMetrics::class)->overdueByMonth(PortfolioScope::agency($bail['agency']->id), $novembre, $novembre->endOfMonth());
        $this->assertStringNotContainsString('150000', (string) json_encode($impayes));
        $this->assertSame('15.00', (string) $bail['payment']->fresh()->agency_commission_rate_at_payment);
    }

    /** P315.05 — webhook puis nouvel essai et vérification, à une autre heure : celle d'origine est toujours lisible. */
    public function test_l_heure_du_fournisseur_reste_dans_la_trace(): void
    {
        $bail = $this->checkoutOuvert();
        $this->travelTo('2026-12-01 10:05:00');
        $this->waveWebhook('spy_txn_1', 150_000, whenCompleted: '2026-12-01T10:02:00Z')->assertOk();
        $trace = $bail['payment']->fresh()->metadata[PaymentDates::TRACE];

        $this->travelTo('2026-12-04 08:00:00');
        $this->waveWebhook('spy_txn_1', 150_000, whenCompleted: '2026-12-03T10:02:00Z')->assertOk();
        $this->wave->regleeLe('2026-12-03T11:00:00Z');
        app(PaymentGatewayService::class)->verify($bail['payment']->fresh());

        $this->assertCount(1, $trace);
        $this->assertSame('2026-12-01T10:02:00+00:00', $trace[0]['provider_at']);
        $this->assertSame('2026-12-01T10:05:00+00:00', $trace[0]['processed_at']);
        $this->assertSame($trace, $bail['payment']->fresh()->metadata[PaymentDates::TRACE]);
    }

    /** P315.05 — après une vérification seule aussi, et l'heure écartée par ses bornes reste lisible. */
    #[TestWith(['2026-12-01T10:02:00Z', '2026-12-01T10:02:00+00:00'])]
    #[TestWith(['2026-12-25T10:02:00Z', '2026-12-25T10:02:00+00:00'])]
    #[TestWith([null, null])]
    public function test_une_verification_garde_aussi_l_heure_du_fournisseur(?string $quand, ?string $attendu): void
    {
        $bail = $this->checkoutOuvert();
        $this->travelTo('2026-12-10 11:00:00');
        $this->wave->regleeLe($quand);
        app(PaymentGatewayService::class)->verify($bail['payment']->fresh());

        $this->assertSame($attendu, $bail['payment']->fresh()->metadata[PaymentDates::TRACE][0]['provider_at']);
    }

    /** P315.06 — Orange Money ne date rien : remboursé, tombé en erreur, rejoué trois jours plus tard → sa première réception. */
    public function test_un_remboursement_rejoue_porte_sa_premiere_date(): void
    {
        $bail = $this->leaseDue(null, ['status' => PaymentStatus::Paid, 'paid_at' => '2026-11-10 09:00:00', 'late_fee_amount' => null, 'transaction_id' => 'om_1',
            'metadata' => ['gateway' => ['provider' => 'orange_money', 'transaction_id' => 'om_1', 'settled_by' => 'om_1']]]);
        $integration = Integration::factory()->create([
            'agency_id' => $bail['agency']->id, 'provider' => 'orange_money', 'is_active' => true, 'credentials' => ['webhook_secret' => 'secret-om'],
        ]);
        $this->travelTo('2026-11-29 15:00:00');
        self::$panne = true;
        $corps = json_encode(['pay_token' => 'om_1', 'status' => 'REFUNDED', 'amount' => 150_000, 'currency' => 'XOF']);
        $this->call('POST', '/api/webhooks/payments/orange_money/'.$integration->webhook_token, [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_X_OM_SIGNATURE' => hash_hmac('sha256', $corps, 'secret-om'),
        ], $corps)->assertStatus(500);
        self::$panne = false;

        $this->travelTo('2026-12-02 10:00:00');
        $this->rejouer(IntegrationWebhookLog::query()->sole());

        $sortie = Payout::query()->where('refunded_payment_id', $bail['payment']->id)->sole();
        $this->assertSame(PayoutStatus::Completed, $sortie->status);
        $this->assertSame(['2026-11-29 15:00:00', '2026-11-29'], [$sortie->processed_at->toDateTimeString(), $sortie->period_start->toDateString()]);
    }

    /** P315.06 — un remboursement reçu avant son `paid` garde sa date quand le `paid` l'applique. */
    public function test_un_remboursement_recu_avant_son_paiement_garde_sa_date(): void
    {
        $bail = $this->leaseDue(null, ['status' => PaymentStatus::Pending, 'late_fee_amount' => null, 'transaction_id' => 'om_1']);
        $integration = Integration::factory()->create([
            'agency_id' => $bail['agency']->id, 'provider' => 'orange_money', 'is_active' => true, 'credentials' => ['webhook_secret' => 'secret-om'],
        ]);
        foreach (['REFUNDED' => '2026-12-02 10:00:00', 'SUCCESS' => '2026-12-05 10:00:00'] as $statut => $quand) {
            $this->travelTo($quand);
            $corps = json_encode(['pay_token' => 'om_1', 'status' => $statut, 'amount' => 150_000, 'currency' => 'XOF']);
            $this->call('POST', '/api/webhooks/payments/orange_money/'.$integration->webhook_token, [], [], [], [
                'CONTENT_TYPE' => 'application/json', 'HTTP_X_OM_SIGNATURE' => hash_hmac('sha256', $corps, 'secret-om'),
            ], $corps)->assertOk();
        }

        $this->assertSame(PaymentStatus::Refunded, $bail['payment']->fresh()->status);
        $this->assertSame('2026-12-02 10:00:00', Payout::query()->where('refunded_payment_id', $bail['payment']->id)->sole()->processed_at->toDateTimeString());
    }

    /** Lemon Squeezy date sa commande (`created_at`) et son remboursement (`refunded_at`). */
    public function test_lemon_squeezy_date_la_commande_et_son_remboursement(): void
    {
        $bail = $this->leaseDue(null, ['status' => PaymentStatus::Pending, 'late_fee_amount' => null]);
        $integration = Integration::factory()->create([
            'agency_id' => $bail['agency']->id, 'provider' => 'lemon_squeezy', 'is_active' => true,
            'credentials' => ['api_key' => 'k', 'signing_secret' => 'secret-ls', 'store_id' => '1'],
        ]);
        $bail['payment']->forceFill([
            'transaction_id' => 'checkout-uuid',
            'metadata' => ['gateway' => ['provider' => 'lemon_squeezy', 'transaction_id' => 'checkout-uuid', 'integration_id' => $integration->id, 'initiated_at' => now()->toIso8601String()]],
        ])->save();
        $this->travelTo('2026-12-08 08:00:00');
        foreach (['order_created', 'order_refunded'] as $evenement) {
            $corps = json_encode([
                'meta' => ['event_name' => $evenement, 'custom_data' => ['payment_id' => (string) $bail['payment']->id, 'payment_type' => LeasePayment::class]],
                'data' => ['id' => 'commande-1', 'attributes' => [
                    'total' => 15_000_000, 'currency' => 'XOF', 'status' => 'paid',
                    'created_at' => '2026-12-01T10:02:00.000000Z', 'refunded_at' => $evenement === 'order_refunded' ? '2026-12-06T14:00:00.000000Z' : null,
                ]],
            ]);
            $this->call('POST', '/api/webhooks/payments/lemon_squeezy/'.$integration->webhook_token, [], [], [], [
                'CONTENT_TYPE' => 'application/json', 'HTTP_X_SIGNATURE' => hash_hmac('sha256', $corps, 'secret-ls'),
            ], $corps)->assertOk();
        }

        $this->assertSame('2026-12-01 10:02:00', $this->dates($bail['payment'])[0]);
        $this->assertSame('2026-12-06 14:00:00', Payout::query()->where('refunded_payment_id', $bail['payment']->id)->sole()->processed_at->toDateTimeString());
    }
}
