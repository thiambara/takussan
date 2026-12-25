<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\IntegrationWebhookLog;
use App\Services\Model\LeasePaymentService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\LeasePaymentLinkService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\Support\EnvoisParCode;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-602 (ADR-0051 §2) — la quittance d'un paiement en ligne part UNE fois, au passage à `paid`,
 * vers le locataire même sans compte, et le bailleur est prévenu.
 */
class RentReceiptAfterOnlinePaymentTest extends TestCase
{
    use EnvoisParCode, LeaseDueFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        config()->set('app.frontend_url', 'https://front.test');
        config()->set('laravel-pdf.driver', 'dompdf');
    }

    /** @return array{0: array<string, mixed>, 1: string, 2: object} */
    private function initiatedWithoutAccount(): array
    {
        $ctx = $this->leaseDue();
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => '+221771234567'])->save();
        $spy = $this->fakeWave();
        $token = substr(app(LeasePaymentLinkService::class)->urlFor($ctx['payment']), strlen('https://front.test/pay/'));
        $this->postJson("/api/pay/{$token}/initiate", ['provider' => 'wave'])->assertOk();

        return [$ctx, $token, $spy];
    }

    /**
     * AC18 — un locataire SANS COMPTE paie par son lien : une quittance vers son téléphone (lien
     * `/pay/{jeton}`), le bailleur prévenu ; le PDF se télécharge une fois payé, 409 avant.
     */
    public function test_a_tenant_without_account_receives_the_receipt_and_the_landlord_is_told(): void
    {
        [$ctx, $token] = $this->initiatedWithoutAccount();
        $this->getJson("/api/pay/{$token}/receipt")->assertStatus(409)->assertJsonPath('code', 'pay_link.receipt_unavailable');

        $this->waveWebhook('spy_txn_1', 150000)->assertOk();
        $this->assertSame(PaymentStatus::Paid, $ctx['payment']->fresh()->status);

        $envois = self::envoisALaDemande(NotificationCode::LeasePaymentSettledOnline);
        $this->assertCount(1, $envois);
        [$notification] = $envois->first();
        $this->assertSame("https://front.test/fr/pay/{$token}", $notification->params['receipt_url']);
        $this->assertSame(1, self::nombreDEnvois($ctx['lease']->landlord, NotificationCode::LeasePaymentReceivedLandlord));

        $pdf = $this->get("/api/pay/{$token}/receipt")->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $pdf->headers->get('Content-Type'));
    }

    /**
     * Un locataire AVEC compte : la quittance part à son compte, une fois. Son téléphone est
     * vérifié : sans cela, le canal mobile part aussi au numéro de sa fiche (TCK-1493,
     * `RelaisMobileDuCompteTest`).
     */
    public function test_a_tenant_with_account_receives_it_on_the_account(): void
    {
        $ctx = $this->leaseDue();
        $ctx['tenant']->forceFill(['phone_verified_at' => now()])->save();
        $this->fakeWave();
        $this->actingAs($ctx['tenant'], 'sanctum');
        $this->postJson('/api/lease-payments/'.$ctx['payment']->id.'/initiate', ['provider' => 'wave'])->assertOk();
        $this->waveWebhook('spy_txn_1', 150000)->assertOk();

        $this->assertSame(1, self::nombreDEnvois($ctx['tenant'], NotificationCode::LeasePaymentSettledOnline));
        $this->assertCount(0, self::envoisALaDemande(NotificationCode::LeasePaymentSettledOnline));
    }

    /**
     * AC19 — le webhook DEUX fois, le rejeu de sa ligne, puis `verify` : une seule quittance, un seul
     * avis au bailleur.
     */
    public function test_webhook_twice_replay_and_verify_send_a_single_receipt(): void
    {
        [$ctx, $token, $spy] = $this->initiatedWithoutAccount();

        $this->waveWebhook('spy_txn_1', 150000)->assertOk();
        $this->waveWebhook('spy_txn_1', 150000)->assertOk();

        $log = IntegrationWebhookLog::query()->where('channel', 'payment')->latest('id')->firstOrFail();
        DB::table('integration_webhook_logs')->where('id', $log->id)->update(['status' => 'failed']);
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$log->id}/replay")->assertOk();

        $spy->reglerALaVerification();
        $this->postJson("/api/pay/{$token}/verify")->assertOk()->assertJsonPath('data.status', 'paid');

        $this->assertCount(1, self::envoisALaDemande(NotificationCode::LeasePaymentSettledOnline));
        $this->assertSame(1, self::nombreDEnvois($ctx['lease']->landlord, NotificationCode::LeasePaymentReceivedLandlord));
    }

    /**
     * Raccord TCK-596 — l'échéance est ANNULÉE (renouvellement) pendant que le checkout du lien est
     * ouvert. Le webhook, puis le rejeu de sa ligne, ne la ressoldent pas : elle reste `cancelled`,
     * l'encaissement est inscrit UNE fois à rembourser, aucune quittance ne part, et le lien rend 410.
     */
    public function test_a_cancelled_instalment_is_never_settled_by_the_webhook_nor_its_replay(): void
    {
        [$ctx, $token] = $this->initiatedWithoutAccount();
        DB::table('lease_payments')->where('id', $ctx['payment']->id)->update(['status' => PaymentStatus::Cancelled->value]);

        $this->waveWebhook('spy_txn_1', 150000)->assertOk();
        $payment = $ctx['payment']->fresh();
        $this->assertSame(PaymentStatus::Cancelled, $payment->status);
        $this->assertCount(1, $payment->metadata['gateway_duplicate_payment']);

        $log = IntegrationWebhookLog::query()->where('channel', 'payment')->latest('id')->firstOrFail();
        DB::table('integration_webhook_logs')->where('id', $log->id)->update(['status' => 'failed']);
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$log->id}/replay")
            ->assertOk()
            ->assertJsonPath('data.status', IntegrationWebhookLog::STATUS_PROCESSED);

        $payment = $ctx['payment']->fresh();
        $this->assertSame(PaymentStatus::Cancelled, $payment->status, 'Le rejeu ne ressolde pas une échéance annulée.');
        $this->assertCount(1, $payment->metadata['gateway_duplicate_payment'], 'Le rejeu ne recompte pas le même règlement.');
        $this->assertCount(0, self::envoisALaDemande(NotificationCode::LeasePaymentSettledOnline));
        $this->assertSame(0, self::nombreDEnvois($ctx['lease']->landlord, NotificationCode::LeasePaymentReceivedLandlord));

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/pay/{$token}")->assertStatus(410)->assertJsonPath('code', 'pay_link.gone');
    }

    /**
     * VERIF-602 M1 — au retour du fournisseur, la page appelle `verify` pendant que le webhook du
     * même règlement arrive. Le webhook solde PENDANT l'appel au fournisseur : `verify` relit
     * l'échéance sous verrou, dans SA transaction, après l'appel — une seule quittance, un seul avis
     * au bailleur, et l'entrée `gateway_events` du webhook n'est pas écrasée.
     */
    public function test_verify_racing_the_webhook_sends_a_single_receipt_and_keeps_the_webhook_event(): void
    {
        [$ctx, $token, $spy] = $this->initiatedWithoutAccount();
        $spy->reglerALaVerification();
        $spy->pendantLaVerification(function (): void {
            $this->waveWebhook('spy_txn_1', 150000)->assertOk();
        });

        $base = DB::transactionLevel();
        $locksAfterCall = [];
        DB::listen(function (QueryExecuted $query) use ($spy, &$locksAfterCall): void {
            if ($spy->verifications !== [] && preg_match('/from "lease_payments" .*for update/i', $query->sql)) {
                $locksAfterCall[] = DB::transactionLevel();
            }
        });

        $this->postJson("/api/pay/{$token}/verify")->assertOk()->assertJsonPath('data.status', 'paid');

        $this->assertNotEmpty($locksAfterCall, "verify : l'échéance n'est pas relue FOR UPDATE après l'appel au fournisseur");
        foreach ($locksAfterCall as $level) {
            $this->assertGreaterThan($base, $level, "verify : le FOR UPDATE n'est tenu par aucune transaction du code");
        }
        $this->assertCount(1, self::envoisALaDemande(NotificationCode::LeasePaymentSettledOnline));
        $this->assertSame(1, self::nombreDEnvois($ctx['lease']->landlord, NotificationCode::LeasePaymentReceivedLandlord));
        $events = $ctx['payment']->fresh()->metadata['gateway_events'] ?? [];
        $this->assertCount(1, $events, "L'entrée du webhook survit à verify.");
    }

    /** AC19 — `verify` seul (webhook perdu) : une quittance. */
    public function test_verify_alone_sends_one_receipt(): void
    {
        [, $token, $spy] = $this->initiatedWithoutAccount();
        $spy->reglerALaVerification();

        $this->postJson("/api/pay/{$token}/verify")->assertOk()->assertJsonPath('data.status', 'paid');
        $this->postJson("/api/pay/{$token}/verify")->assertOk();

        $this->assertCount(1, self::envoisALaDemande(NotificationCode::LeasePaymentSettledOnline));
    }

    /** P324.07 (TCK-3762) — la caution réglée, par chacune des deux voies : « Caution reçue », jamais « Loyer reçu ». */
    public function test_une_caution_reglee_a_la_main_ou_en_ligne_s_annonce_detenue_au_bailleur(): void
    {
        $sansPenalite = ['payment_type' => LeasePaymentType::Deposit, 'late_fee_amount' => null, 'late_fee_applied_at' => null];
        $aLaMain = $this->leaseDue(null, $sansPenalite);
        app(LeasePaymentService::class)->markPaid($aLaMain['payment'], ['payment_method' => 'cash'], $aLaMain['agent']);

        $enLigne = $this->leaseDue(null, $sansPenalite);
        $this->fakeWave();
        $this->actingAs($enLigne['tenant'], 'sanctum');
        $this->postJson('/api/lease-payments/'.$enLigne['payment']->id.'/initiate', ['provider' => 'wave'])->assertOk();
        $this->waveWebhook('spy_txn_1', 150000)->assertOk();

        foreach (['à la main' => $aLaMain, 'en ligne' => $enLigne] as $voie => $ctx) {
            $this->assertSame(PaymentStatus::Paid, $ctx['payment']->fresh()->status, $voie);
            $this->assertSame(1, self::nombreDEnvois($ctx['lease']->landlord, NotificationCode::LeaseDepositReceivedLandlord), $voie);
            $this->assertSame(0, self::nombreDEnvois($ctx['lease']->landlord, NotificationCode::LeasePaymentReceivedLandlord), $voie);
        }
        $rendu = app(NotificationRenderer::class)->render(NotificationCode::LeaseDepositReceivedLandlord, [
            'amount' => ['amount' => '400000.00', 'currency' => 'XOF'], 'property' => 'Villa Almadies', 'tenant' => 'Awa Diop',
        ], 'fr');
        $this->assertStringContainsString('détenue', $rendu);
        $this->assertStringContainsString('ne vous est pas reversée', $rendu);
    }
}
