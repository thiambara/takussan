<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Exceptions\ApiError;
use App\Http\Resources\LeasePaymentResource;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\SendLeasePaymentReminders;
use App\Models\Agency;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\BankStatementStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\PayoutMethod;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Accounting\PaymentSearchService;
use App\Services\Accounting\ReconciliationMatcher;
use App\Services\Billing\PlatformPayoutService;
use App\Services\Invoice\OverdueReminderService;
use App\Services\Model\PayoutService;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\PayoutApprovalRule;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\FakeSmsRouter;
use Tests\Support\RotationDAppKey;
use Tests\TestCase;

/**
 * TCK-594 — les contournements que la vérification adverse a reproduits (VERIF-594), un test par
 * point. Le chemin nominal est couvert ailleurs ; ici, chaque test rejoue le détour d'un attaquant
 * ou d'une personne seule, et vérifie qu'il est refusé.
 */
class PayoutBypassTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;
    use RotationDAppKey;

    /**
     * B-1 — après une prise de compte, l'attaquant change le téléphone, le revérifie, puis déclare son
     * numéro comme destination. Rien n'est vérifié d'office : l'agence ne paie pas tant qu'un de ses
     * membres n'a pas vérifié la destination.
     */
    public function test_b1_a_destination_equal_to_a_freshly_verified_phone_is_not_verified(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        // Depuis TCK-589 (p3-1), remplacer un numéro VÉRIFIÉ exige une preuve que la prise de compte
        // n'a pas : le compte part donc d'un numéro non vérifié, et la vérification fraîche du
        // nouveau numéro reste le cas éprouvé — elle ne vaut rien pour la destination.
        $landlord->forceFill(['phone' => '+221770000001', 'phone_verified_at' => null])->save();
        $issuer = $this->agencyAdmin($agency);

        // TCK-589 — la réponse de `send-otp` est neutre (plus de `debug_code`) : le code se lit au SMS.
        $sms = FakeSmsRouter::install();
        $this->actingWithStepUp($landlord);
        $this->postJson('/api/auth/phone/send-otp', ['phone' => '+221778887766'])->assertOk();
        $this->postJson('/api/auth/phone/verify-otp', ['code' => $sms->lastCodeFor('+221778887766')])->assertOk();
        $this->assertNotNull($landlord->fresh()->phone_verified_at);

        $methodId = $this->postJson('/api/me/payout-methods', ['kind' => 'wave', 'account_identifier' => '+221778887766', 'is_default' => true])
            ->assertCreated()
            ->assertJsonPath('data.verified', false)
            ->json('data.id');

        $this->actingWithStepUp($issuer);
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), 300_000);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id]])
            ->assertCreated()->json('data.id');

        $this->postJson("/api/payouts/{$id}/mark-processed", [
            'payment_method' => 'wave', 'transaction_id' => 'W-9', 'payout_method_id' => $methodId,
        ])->assertStatus(422)->assertJsonPath('code', 'payout.unverified_destination');

        // Un membre de l'agence vérifie : le paiement passe.
        $this->actingWithStepUp($this->agencyAgent($agency));
        $this->postJson("/api/payout-methods/{$methodId}/verify")->assertOk();
        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", [
            'payment_method' => 'wave', 'transaction_id' => 'W-9', 'payout_method_id' => $methodId,
        ])->assertOk()->assertJsonPath('data.status', 'completed');
        $this->assertSame(1, PayoutMethod::query()->count());
    }

    /**
     * M-5 — `mark-failed` et `cancel` jugeaient le statut sur le modèle lié, hors verrou. En
     * concurrence réelle, un reversement payé repassait `failed` et ses pièces se détachaient : les
     * loyers redevenaient reversables (double paiement). Le modèle chargé AVANT le paiement rejoue
     * exactement ce que voyait le second processus.
     */
    public function test_m5_a_stale_mark_failed_or_cancel_does_not_undo_a_payment(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $this->actingWithStepUp($this->agencyAdmin($agency));
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), 100_000);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id]])
            ->assertCreated()->json('data.id');

        $stale = Payout::query()->findOrFail($id);
        $this->assertSame(PayoutStatus::Pending, $stale->status);

        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'check', 'transaction_id' => 'CHQ-1'])->assertOk();

        foreach (['markFailed' => 'payout.cannot_fail', 'cancel' => 'payout.cannot_cancel'] as $gesture => $code) {
            try {
                $gesture === 'markFailed'
                    ? app(PayoutService::class)->markFailed($stale, ['failed_reason' => 'course'])
                    : app(PayoutService::class)->cancel($stale);
                $this->fail("{$gesture} a défait un paiement.");
            } catch (ApiError $e) {
                $this->assertSame(422, $e->getStatusCode());
                $this->assertSame($code, $e->errorCode);
            }
        }

        $payout = Payout::query()->findOrFail($id);
        $this->assertSame(PayoutStatus::Completed, $payout->status);
        $this->assertSame(1, $payout->leasePayments()->count(), 'les pièces restent attachées');
    }

    /** M-5 — le modèle lui-même refuse toute sortie de `completed`, quel que soit le chemin. */
    public function test_m5_the_model_refuses_to_leave_completed(): void
    {
        $payout = Payout::factory()->create(['status' => PayoutStatus::Completed]);

        foreach ([PayoutStatus::Failed, PayoutStatus::Cancelled] as $target) {
            try {
                $payout->fresh()->update(['status' => $target]);
                $this->fail("completed → {$target->value} accepté.");
            } catch (ApiError $e) {
                $this->assertSame('payout.status_transition_invalid', $e->errorCode);
            }
        }
        $this->assertSame(PayoutStatus::Completed, $payout->fresh()->status);
    }

    /**
     * M-1 — le seuil se jugeait reversement par reversement : deux fois 60 000 sous un seuil de
     * 100 000 passaient d'une seule main. Il se juge désormais sur le cumul des nets NON approuvés
     * vers le même bénéficiaire, dans l'agence, sur 30 jours glissants — un reversement déjà payé
     * compte, un reversement approuvé ne compte plus.
     */
    public function test_m1_splitting_under_the_threshold_still_requires_an_approval(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlord = $this->landlordOf($agency);
        $other = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $approver = $this->agencyAdmin($agency);
        $this->actingWithStepUp($issuer);

        $first = $this->createFor($agency, $landlord, 60_000)->assertJsonPath('data.status', 'pending')->json('data.id');
        $this->postJson("/api/payouts/{$first}/mark-processed", ['payment_method' => 'check', 'transaction_id' => 'CHQ-1'])->assertOk();

        // La préparation le dit avant la création.
        $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2026-01-01&period_end=2026-12-31")
            ->assertOk()->assertJsonPath('data.requires_approval', false);
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), 60_000);
        $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2026-01-01&period_end=2026-12-31")
            ->assertOk()->assertJsonPath('data.requires_approval', true);
        $second = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id]])
            ->assertCreated()->assertJsonPath('data.status', 'awaiting_approval')->json('data.id');

        // Un autre bénéficiaire n'hérite pas du cumul.
        $this->createFor($agency, $other, 60_000)->assertJsonPath('data.status', 'pending');

        // Approuvé, le second ne compte plus : le suivant repart de 60 000 non approuvés.
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$second}/approve")->assertOk();
        $this->actingWithStepUp($issuer);
        $this->createFor($agency, $landlord, 30_000)->assertJsonPath('data.status', 'pending');

        // Hors de la fenêtre de 30 jours, un reversement non approuvé ne compte plus. Sans fenêtre, 60 000 + 30 000 + 15 000 dépasseraient le seuil.
        Payout::query()->whereKey($first)->update(['created_at' => now()->subDays(31)]);
        $this->createFor($agency, $landlord, 15_000)->assertJsonPath('data.status', 'pending');
    }

    private function createFor(Agency $agency, User $landlord, int $net): TestResponse
    {
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), $net);

        return $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id]])->assertCreated();
    }

    /**
     * M-3 — la caution rendue naissait `pending`, sans passer par le seuil : avec un seuil à 0
     * (approbation toujours exigée), 1 500 000 sortaient d'une seule main.
     */
    public function test_m3_a_deposit_refund_goes_through_the_four_eyes(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 0])->save();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord);
        $lease->forceFill(['status' => LeaseStatus::Terminated, 'deposit_amount' => 1_500_000])->save();
        $this->leasePayment($lease, (float) $lease->deposit_amount, LeasePaymentType::Deposit);
        $admin = $this->agencyAdmin($agency);
        $approver = $this->agencyAdmin($agency);
        $this->actingWithStepUp($admin);

        $id = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 1_500_000])
            ->assertCreated()->json('data.payout_id');
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::query()->findOrFail($id)->status);
        Notification::assertSentTo($approver, CodedNotification::class, fn ($n): bool => $n->code === NotificationCode::PayoutAwaitingApproval);

        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'check', 'transaction_id' => 'CHQ-7'])
            ->assertStatus(422)->assertJsonPath('code', 'payout.awaiting_approval');

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();
        $this->actingWithStepUp($admin);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'check', 'transaction_id' => 'CHQ-7'])
            ->assertOk()->assertJsonPath('data.status', 'completed');
    }

    /**
     * M-6 — `verified_at` était global : vérifiée par l'agence A, une destination servait à payer
     * depuis l'agence B où le titulaire est aussi bailleur. La vérification vaut par agence.
     */
    public function test_m6_a_destination_verified_by_one_agency_does_not_pay_from_another(): void
    {
        Notification::fake();
        $a = $this->moneyAgency();
        $b = $this->moneyAgency();
        $landlord = User::factory()->withOwnerProfile($a)->create();
        OwnerProfile::factory()->create(['user_id' => $landlord->id, 'agency_id' => $b->id]);
        $method = PayoutMethod::factory()->create(['user_id' => $landlord->id]);

        $this->actingWithStepUp($this->agencyAgent($a));
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertOk()->assertJsonPath('data.verified', true);

        $payerB = $this->agencyAdmin($b);
        $this->actingWithStepUp($payerB);
        // L'agence B la lit non vérifiée, partout où elle la lit.
        $this->getJson("/api/payout-methods?filter[user_id]={$landlord->id}")->assertOk()->assertJsonPath('data.0.verified', false);
        $rent = $this->leasePayment($this->leaseOf($b, $landlord, 0), 100_000);
        $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2026-01-01&period_end=2026-12-31")
            ->assertOk()->assertJsonPath('data.payout_methods.0.verified', false);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id]])
            ->assertCreated()->json('data.id');

        $body = ['payment_method' => 'wave', 'transaction_id' => 'W-B', 'payout_method_id' => $method->id];
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)
            ->assertStatus(422)->assertJsonPath('code', 'payout.unverified_destination');

        // Vérifiée par un membre de B, elle sert depuis B.
        $this->actingWithStepUp($this->agencyAgent($b));
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertOk();
        $this->actingWithStepUp($payerB);
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)->assertOk();
        $this->assertSame(2, $method->verifications()->count());
    }

    /**
     * M-4 — l'approbation ne couvrait que le net. Le numéro de la destination approuvée changeait
     * (même `id`), était revérifié, et l'argent partait ailleurs que ce que l'approbateur avait vu.
     */
    public function test_m4_the_destination_changed_after_approval_is_refused(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $m1 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create([
            'user_id' => $landlord->id, 'account_identifier' => '+221771111111', 'masked_identifier' => PayoutMethod::mask('+221771111111'),
        ]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $m1);

        // L'approbateur voit la destination qu'il approuve, masquée.
        $this->actingWithStepUp($approver);
        $this->getJson("/api/payouts/{$id}")->assertOk()->assertJsonPath('data.payout_method_masked', '•••• 1111');
        $this->postJson("/api/payouts/{$id}/approve")->assertOk()->assertJsonPath('data.approved_destination_masked', '•••• 1111');

        // Le compte du bailleur change le numéro de la MÊME destination ; un tiers la revérifie.
        $this->actingWithStepUp($landlord);
        $this->patchJson("/api/me/payout-methods/{$m1->id}", ['account_identifier' => '+221779999999'])->assertOk();
        $this->actingWithStepUp($agent);
        $this->postJson("/api/payout-methods/{$m1->id}/verify")->assertOk();

        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-1'])
            ->assertStatus(422)->assertJsonPath('code', 'payout.destination_changed_since_approval');
        $this->assertSame(PayoutStatus::Pending, Payout::query()->findOrFail($id)->status);
    }

    /**
     * TCK-2430 (ADR-0084) — l'empreinte approuvée est un HMAC sous `APP_KEY` : une rotation qui garde l'ancienne clé
     * dans `APP_PREVIOUS_KEYS` ne bloque pas un versement approuvé avant elle vers la même destination.
     */
    public function test_m4_une_rotation_d_app_key_ne_bloque_pas_la_destination_approuvee_avant_elle(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $m1 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create(['user_id' => $landlord->id]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $m1);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();

        $this->tournerAppKey();

        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-R', 'payout_method_id' => $m1->id])
            ->assertOk()->assertJsonPath('data.payout_method_id', $m1->id);
    }

    /** TCK-614 (AC3) — la procédure complète : clé d'empreinte posée, recalcul, rotation, ré-chiffrement, RETRAIT. */
    private function poserLaCleTournerEtRetirer(): void
    {
        config(['app.hmac_key' => 'cle-d-empreinte-de-test']);
        $this->artisan('security:rehash-fingerprints')->assertExitCode(0);
        $this->tournerAppKey();
        $this->artisan('security:reencrypt')->assertExitCode(0);
        config(['app.previous_keys' => []]);
        $this->app->forgetInstance('encrypter');
        Crypt::clearResolvedInstance('encrypter');
    }

    /**
     * TCK-614 (AC3) — approuvé sous l'ancienne `APP_KEY`, le versement se paie après `security:rehash-fingerprints`,
     * `security:reencrypt` et le retrait de cette clé d'`APP_PREVIOUS_KEYS`.
     */
    public function test_tck614_ac3_un_versement_approuve_avant_la_rotation_se_paie_apres_le_retrait_de_l_ancienne_cle(): void
    {
        Notification::fake();
        config(['app.hmac_key' => null]);
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $m1 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create(['user_id' => $landlord->id]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $m1);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();

        $this->poserLaCleTournerEtRetirer();

        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-614', 'payout_method_id' => $m1->id])
            ->assertOk()->assertJsonPath('data.payout_method_id', $m1->id);
    }

    /**
     * TCK-614 — le recalcul ne BLANCHIT pas une destination changée depuis l'approbation : il la compte (`changees`),
     * ne réécrit pas l'empreinte approuvée, et le paiement reste refusé.
     */
    public function test_tck614_le_recalcul_ne_blanchit_pas_une_destination_changee_depuis_l_approbation(): void
    {
        Notification::fake();
        config(['app.hmac_key' => null]);
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $m1 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create(['user_id' => $landlord->id]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $m1);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();
        $approuvee = Payout::query()->findOrFail($id)->metadata['approved_destination_fingerprint'];
        $m1->forceFill(['account_identifier' => '+221770000099'])->save();

        config(['app.hmac_key' => 'cle-d-empreinte-de-test']);
        $this->artisan('security:rehash-fingerprints')
            ->expectsOutputToContain('versements — reecrites=0 courantes=0 changees=1 sans_source=0')
            ->assertExitCode(0);

        $this->assertSame($approuvee, Payout::query()->findOrFail($id)->metadata['approved_destination_fingerprint']);
        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-614b', 'payout_method_id' => $m1->id])
            ->assertStatus(422)->assertJsonPath('code', 'payout.destination_changed_since_approval');
    }

    /** M-4 — le payeur ne choisit pas une AUTRE destination que celle approuvée, même vérifiée. */
    public function test_m4_another_destination_than_the_approved_one_is_refused(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $m1 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create(['user_id' => $landlord->id]);
        $m2 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create(['user_id' => $landlord->id, 'is_default' => false]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $m1);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();

        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-2', 'payout_method_id' => $m2->id])
            ->assertStatus(422)->assertJsonPath('code', 'payout.destination_changed_since_approval');
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-2', 'payout_method_id' => $m1->id])
            ->assertOk()->assertJsonPath('data.payout_method_id', $m1->id);
    }

    /** M-4 — un reversement approuvé SANS destination ne part pas vers une destination choisie au paiement. */
    public function test_m4_a_payout_approved_without_destination_is_not_paid_to_one(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        // Pas la destination par défaut : sinon la préparation la prend (VERIF-594 N-1).
        $m1 = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))->create(['user_id' => $landlord->id, 'is_default' => false]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, null);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();

        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-3', 'payout_method_id' => $m1->id])
            ->assertStatus(422)->assertJsonPath('code', 'payout.destination_changed_since_approval');
        // Un chèque ne part vers aucune destination : il reste permis.
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'check', 'transaction_id' => 'CHQ-3'])->assertOk();
    }

    /**
     * M-4 — celui qui a vérifié une destination ne la paie pas dans les 24 h qui suivent, approbation
     * ou non : sinon il vérifie le numéro qu'il veut et paie aussitôt, seul.
     */
    public function test_m4_the_verifier_does_not_pay_the_destination_within_24_hours(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $payer = $this->agencyAdmin($agency);
        $method = PayoutMethod::factory()->create(['user_id' => $landlord->id]);
        $this->actingWithStepUp($payer);
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), 50_000);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id], 'payout_method_id' => $method->id])
            ->assertCreated()->assertJsonPath('data.status', 'pending')->json('data.id');

        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertOk();
        $body = ['payment_method' => 'wave', 'transaction_id' => 'W-4'];
        $this->travel(1)->hours();
        $this->actingWithStepUp($payer);
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)
            ->assertForbidden()->assertJsonPath('code', 'payout.verifier_cannot_pay_yet');

        $this->travel(24)->hours();
        $this->actingWithStepUp($payer);
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)->assertOk();
    }

    /** @return array{0: Agency, 1: User, 2: User, 3: User, 4: User} */
    private function fourEyesAgency(): array
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();

        return [$agency, $this->landlordOf($agency), $this->agencyAdmin($agency), $this->agencyAdmin($agency), $this->agencyAgent($agency)];
    }

    private function awaitingPayoutTo(Agency $agency, User $landlord, User $issuer, ?PayoutMethod $method): int
    {
        $this->actingWithStepUp($issuer);
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), 150_000);

        return $this->postJson('/api/payouts', array_filter([
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => [$rent->id],
            'payout_method_id' => $method?->id,
            'payment_method' => 'wave',
        ]))->assertCreated()->assertJsonPath('data.status', 'awaiting_approval')->json('data.id');
    }

    /**
     * M-2 — celui qui allait payer coupait le seuil seul, payait seul, puis le remettait. Relâcher
     * le contrôle (le couper, ou le relever) attend désormais un SECOND détenteur de
     * `payouts.approve` ; le resserrer reste immédiat.
     */
    public function test_m2_relaxing_the_threshold_waits_for_a_second_approver(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $a = $this->agencyAdmin($agency);
        $b = $this->agencyAdmin($agency);
        $this->actingWithStepUp($a);

        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])->assertOk();
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])
            ->assertStatus(202)
            ->assertJsonPath('data.payout_approval_threshold', 100000)
            ->assertJsonPath('data.pending_payout_threshold_change.threshold', null)
            ->assertJsonPath('data.pending_payout_threshold_change.requested_by_id', $a->id);
        Notification::assertSentTo($b, CodedNotification::class, fn ($n): bool => $n->code === NotificationCode::PayoutThresholdRelaxRequested);
        Notification::assertNotSentTo($a, CodedNotification::class, fn ($n): bool => $n->code === NotificationCode::PayoutThresholdRelaxRequested);

        // Tant que personne n'a confirmé, le seuil tient.
        $this->createFor($agency, $landlord, 5_000_000)->assertJsonPath('data.status', 'awaiting_approval');
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => null])
            ->assertForbidden()->assertJsonPath('code', 'segregation.approve');

        // Un resserrement est immédiat, et remplace la demande.
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 50_000])
            ->assertOk()->assertJsonPath('data.pending_payout_threshold_change', null);
        $this->assertEquals(50000, (float) $agency->fresh()->payout_approval_threshold);

        // Relevé (une hausse relâche aussi), puis confirmé par le second : il prend effet.
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 400_000])->assertStatus(202);
        $this->assertEquals(50000, (float) $agency->fresh()->payout_approval_threshold);
        $this->actingWithStepUp($b);
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => 400_000])
            ->assertOk()
            ->assertJsonPath('data.payout_approval_threshold', 400000)
            ->assertJsonPath('data.pending_payout_threshold_change', null);
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => 400_000])
            ->assertStatus(422)->assertJsonPath('code', 'payout.no_pending_threshold_change');
    }

    /** M-2 — une agence qui n'a qu'un détenteur ne relâche pas son seuil : personne ne confirmerait. */
    public function test_m2_a_single_approver_cannot_relax_the_threshold(): void
    {
        $agency = $this->moneyAgency();
        $admin = $this->agencyAdmin($agency);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $this->actingWithStepUp($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])
            ->assertForbidden()->assertJsonPath('code', 'payout.threshold_needs_second_approver');
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);
    }

    /**
     * m-1 — une agence `individual` n'émet pas de `Payout` à un tiers : son argent sort par la chaîne
     * plateforme. L'hôte paie son prestataire par `createForBill`, pas un bailleur tiers par `create`.
     */
    public function test_m1_an_individual_agency_does_not_pay_a_third_party(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency(['kind' => AgencyKind::Individual, 'commission_rate' => 0]);
        $host = $this->agencyAdmin($agency);
        $third = $this->landlordOf($agency);
        $this->actingWithStepUp($host);
        $rent = $this->leasePayment($this->leaseOf($agency, $third, 0), 80_000);

        $this->postJson('/api/payouts', ['landlord_id' => $third->id, 'lease_payment_ids' => [$rent->id]])
            ->assertStatus(422)->assertJsonPath('code', 'payout.individual_third_party');
        $this->assertSame(0, Payout::query()->count());

        // L'hôte lui-même, payé par la plateforme, reste permis. TCK-3090 (ADR-0144) — un autre admin de
        // l'agence le prépare (le bénéficiaire ne prépare pas le sien) : le super-admin n'émet plus hors console.
        OwnerProfile::factory()->create(['user_id' => $host->id, 'agency_id' => $agency->id]);
        $own = $this->leasePayment($this->leaseOf($agency, $host, 0), 80_000);
        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->postJson('/api/payouts', ['landlord_id' => $host->id, 'lease_payment_ids' => [$own->id]])
            ->assertCreated();
    }

    /**
     * m-2 — le bailleur lisait le seuil des quatre yeux de son agence : le connaître aide à fractionner
     * sous lui (M-1). Seuls ceux qui préparent ou approuvent les reversements de l'agence le lisent.
     */
    public function test_m2_the_threshold_is_not_shown_to_a_landlord(): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 250_000])->save();
        $other = $this->moneyAgency();

        $this->actingWithStepUp($this->landlordOf($agency));
        $this->getJson("/api/agencies/{$agency->id}")->assertOk()
            ->assertJsonMissingPath('data.payout_approval_threshold')
            ->assertJsonMissingPath('data.pending_payout_threshold_change');

        // L'administrateur d'une AUTRE agence ne le lit pas davantage.
        $this->actingWithStepUp($this->agencyAdmin($other));
        $this->getJson("/api/agencies/{$agency->id}")->assertJsonMissingPath('data.payout_approval_threshold');

        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->getJson("/api/agencies/{$agency->id}")->assertOk()
            ->assertJsonPath('data.payout_approval_threshold', 250000)
            ->assertJsonPath('data.pending_payout_threshold_change', null);
    }

    /**
     * VERIF-594 N-1 — sans destination à la préparation (la destination par défaut du bailleur n'est
     * pas vérifiée pour l'agence), l'approbateur la fixe en approuvant : elle entre dans l'empreinte
     * figée, et le paiement Wave passe.
     */
    public function test_n1_the_approver_sets_the_destination_and_it_is_paid(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        PayoutMethod::factory()->create(['user_id' => $landlord->id, 'is_default' => true]);
        $verified = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))
            ->create(['user_id' => $landlord->id, 'is_default' => false]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, null);
        $this->assertNull(Payout::query()->findOrFail($id)->payout_method_id);

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve", ['payout_method_id' => $verified->id])->assertOk()
            ->assertJsonPath('data.payout_method_id', $verified->id)
            ->assertJsonPath('data.approved_destination_masked', $verified->masked_identifier);

        $this->actingWithStepUp($issuer);
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'wave', 'transaction_id' => 'W-N1b', 'payout_method_id' => $verified->id])
            ->assertOk()->assertJsonPath('data.status', 'completed');
    }

    /**
     * VERIF-594 N-1 — l'approbateur ne fixe qu'une destination du bénéficiaire vérifiée POUR
     * L'AGENCE : vérifiée par une autre agence, ou d'un autre utilisateur, elle est refusée.
     */
    public function test_n1_the_approver_cannot_set_an_unverified_destination(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver] = $this->fourEyesAgency();
        $elsewhere = PayoutMethod::factory()->verifiedFor($this->moneyAgency(), null, now()->subDays(3))
            ->create(['user_id' => $landlord->id, 'is_default' => false]);
        $foreign = PayoutMethod::factory()->verifiedFor($agency, null, now()->subDays(3))->create();
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, null);

        $this->actingWithStepUp($approver);
        foreach ([$elsewhere, $foreign] as $method) {
            $this->postJson("/api/payouts/{$id}/approve", ['payout_method_id' => $method->id])
                ->assertStatus(422)->assertJsonPath('code', 'payout.unverified_destination');
        }
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::query()->findOrFail($id)->status);
    }

    /**
     * VERIF-594 N-1 — un reversement au bailleur préparé sans destination prend sa destination par
     * défaut, si elle est vérifiée pour l'agence ; vérifiée par une autre agence seulement, aucune.
     */
    public function test_n1_a_landlord_payout_takes_the_default_destination_verified_for_the_agency(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, , $agent] = $this->fourEyesAgency();
        $default = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(3))
            ->create(['user_id' => $landlord->id, 'is_default' => true]);
        $other = $this->landlordOf($agency);
        PayoutMethod::factory()->verifiedFor($this->moneyAgency(), null, now()->subDays(3))
            ->create(['user_id' => $other->id, 'is_default' => true]);

        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, null);
        $this->assertSame($default->id, Payout::query()->findOrFail($id)->payout_method_id);
        $id = $this->awaitingPayoutTo($agency, $other, $issuer, null);
        $this->assertNull(Payout::query()->findOrFail($id)->payout_method_id);
    }

    /**
     * VERIF-594 N-1 — l'approbateur qui ne prépare pas (`payouts.approve` sans `payouts.create`) lit
     * les destinations masquées du bénéficiaire pour en fixer une ; il ne les vérifie pas.
     */
    public function test_n1_an_approver_reads_the_beneficiary_destinations_but_does_not_verify_them(): void
    {
        [$agency, $landlord] = $this->fourEyesAgency();
        $method = PayoutMethod::factory()->create(['user_id' => $landlord->id]);
        $approver = $this->adminWithout($agency, Capability::PayoutsCreate);
        $this->assertTrue($approver->canActAt(Capability::PayoutsApprove, $agency));
        $this->actingWithStepUp($approver);

        $this->getJson('/api/payout-methods?filter[user_id]='.$landlord->id)->assertOk()
            ->assertJsonPath('data.0.id', $method->id)
            ->assertJsonMissingPath('data.0.account_identifier');
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertForbidden();
    }

    /**
     * VERIF-594 passe 2, N-2 — une caution dont l'approbation est refusée (`cancel`, le seul refus de
     * l'approbateur) laissait le bail « caution rendue » sans qu'aucun argent soit parti, et ne se
     * rendait plus jamais (`deposit_refund.already_refunded`).
     */
    public function test_n2_a_refused_deposit_refund_can_be_refunded_again(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 0])->save();
        $lease = $this->leaseOf($agency, $this->landlordOf($agency));
        $lease->forceFill(['status' => LeaseStatus::Terminated, 'deposit_amount' => 400_000])->save();
        $this->leasePayment($lease, (float) $lease->deposit_amount, LeasePaymentType::Deposit);
        $this->actingWithStepUp($this->agencyAdmin($agency));

        $id = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 400_000])->assertCreated()->json('data.payout_id');
        $this->postJson("/api/payouts/{$id}/cancel", ['reason' => 'Préparé par erreur'])->assertOk()->assertJsonPath('data.status', 'cancelled');

        $this->assertEquals(0, (float) $lease->fresh()->deposit_refunded_amount);
        $this->assertNull($lease->fresh()->deposit_refunded_at);
        $this->assertSame(PaymentStatus::Failed, LeasePayment::query()->where('lease_id', $lease->id)->where('payment_type', LeasePaymentType::DepositRefund)->sole()->status);
        $this->assertSame(1, DB::table('activity_log')->where('event', 'deposit_refund_reversed')->where('subject_id', $lease->id)->count());

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 400_000])->assertCreated();
        $this->assertEquals(400000, (float) $lease->fresh()->deposit_refunded_amount);
    }

    /**
     * VERIF-594 passe 2, N-2 — le même défaut sur l'échec du virement, sans seuil ; et un reversement
     * échoué PUIS annulé ne rend pas la caution deux fois. Une restitution partielle garde le reste
     * exact. (Passe 4 : la retenue de la première est annulée par l'agence, sans quoi la caution est
     * soldée et la seconde restitution refusée — P4-2.)
     */
    public function test_n2_a_failed_deposit_refund_is_released_once(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $lease = $this->leaseOf($agency, $this->landlordOf($agency));
        $lease->forceFill(['status' => LeaseStatus::Terminated, 'deposit_amount' => 400_000])->save();
        $this->leasePayment($lease, (float) $lease->deposit_amount, LeasePaymentType::Deposit);
        $this->actingWithStepUp($this->agencyAdmin($agency));

        $partial = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'peinture'])->assertCreated();
        $first = $partial->json('data.payout_id');
        $this->postJson("/api/invoices/{$partial->json('data.invoice_id')}/cancel")->assertOk();
        $second = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000])->assertCreated()->json('data.payout_id');
        $this->postJson("/api/payouts/{$second}/mark-failed", ['failed_reason' => 'numéro erroné'])->assertOk();
        $this->postJson("/api/payouts/{$second}/cancel", ['reason' => 'Préparé par erreur'])->assertOk();

        $this->assertEquals(100000, (float) $lease->fresh()->deposit_refunded_amount, 'le premier reste rendu, le second une fois');
        $this->assertNotNull($lease->fresh()->deposit_refunded_at);
        $this->assertSame(PayoutStatus::Pending, Payout::query()->findOrFail($first)->status);

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000])->assertCreated();
        $this->assertEquals(400000, (float) $lease->fresh()->deposit_refunded_amount);
    }

    /**
     * VERIF-594 passe 2, N-3 — sur 30 jours glissants, un bailleur payé chaque mois de plus de la
     * moitié du seuil passait en approbation un mois sur deux (31/01 puis 28/02). Sur 27 jours, une
     * cadence mensuelle ne se cumule plus avec elle-même ; deux reversements à 10 jours d'écart, si.
     */
    public function test_n3_a_monthly_cadence_does_not_add_up_but_a_split_within_the_month_does(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer] = $this->fourEyesAgency();
        $this->actingWithStepUp($issuer);

        $this->travelTo('2027-01-31 10:00:00');
        $this->createFor($agency, $landlord, 60_000)->assertJsonPath('data.status', 'pending');
        $this->travelTo('2027-02-28 10:00:00');
        $this->createFor($agency, $landlord, 60_000)->assertJsonPath('data.status', 'pending');
        $this->travelTo('2027-03-10 10:00:00');
        $this->createFor($agency, $landlord, 60_000)->assertJsonPath('data.status', 'awaiting_approval');

        // L'écran lit la fenêtre dans la préparation : une seule valeur.
        $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2027-03-01&period_end=2027-03-31")
            ->assertOk()->assertJsonPath('data.approval_window_days', PayoutApprovalRule::WINDOW_DAYS);
        $this->assertSame(27, PayoutApprovalRule::WINDOW_DAYS);
    }

    /**
     * VERIF-594 passe 2, N-4 — une demande de relâchement se confirmait 90 jours plus tard. Elle
     * expire au bout de 7 jours : confirmée après, 422 `payout.threshold_request_expired`, et la
     * demande est effacée ; dans le délai, elle se confirme.
     */
    public function test_n4_a_relax_request_expires_after_seven_days(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        [$a, $b] = [$this->agencyAdmin($agency), $this->agencyAdmin($agency)];
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();

        $this->actingWithStepUp($a);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);
        $this->travel(8)->days();
        $this->actingWithStepUp($b);
        $this->getJson("/api/agencies/{$agency->id}")->assertJsonPath('data.pending_payout_threshold_change', null);
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => null])
            ->assertStatus(422)->assertJsonPath('code', 'payout.threshold_request_expired');
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);
        $this->assertNull($agency->fresh()->pending_payout_threshold_requested_at);
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => null])
            ->assertStatus(422)->assertJsonPath('code', 'payout.no_pending_threshold_change');

        $this->actingWithStepUp($a);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);
        $this->travel(6)->days();
        $this->actingWithStepUp($b);
        $this->getJson("/api/agencies/{$agency->id}")->assertJsonPath('data.pending_payout_threshold_change.threshold', null)
            ->assertJsonPath('data.pending_payout_threshold_change.expires_at', $agency->fresh()->pending_payout_threshold_requested_at->addDays(7)->toIso8601String());
        $this->postJson("/api/agencies/{$agency->id}/payout-threshold/confirm", ['expected_threshold' => null])->assertOk();
        $this->assertNull($agency->fresh()->payout_approval_threshold);
    }

    /**
     * VERIF-594 passe 2, N-5 — A demande 150 000, B lit 150 000, A REMPLACE sa demande par une
     * coupure, B confirme en croyant confirmer 150 000 : le seuil était coupé. La confirmation porte
     * la valeur lue ; différente de la demande en cours, 409 et rien n'est appliqué. Sans elle, 422.
     */
    public function test_n5_a_confirmation_confirms_the_value_it_read(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        [$a, $b] = [$this->agencyAdmin($agency), $this->agencyAdmin($agency)];
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $confirm = "/api/agencies/{$agency->id}/payout-threshold/confirm";

        $this->actingWithStepUp($a);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 150_000])->assertStatus(202);
        $this->actingWithStepUp($b);
        $read = $this->getJson("/api/agencies/{$agency->id}")->json('data.pending_payout_threshold_change.threshold');
        $this->assertEquals(150000, $read);
        $this->actingWithStepUp($a);
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => null])->assertStatus(202);

        $this->actingWithStepUp($b);
        $this->postJson($confirm, ['expected_threshold' => $read])
            ->assertStatus(409)->assertJsonPath('code', 'payout.threshold_request_changed');
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);
        $this->assertNotNull($agency->fresh()->pending_payout_threshold_requested_at, 'la demande reste à confirmer');

        $this->postJson($confirm)->assertStatus(422);
        $this->assertEquals(100000, (float) $agency->fresh()->payout_approval_threshold);
        $this->postJson($confirm, ['expected_threshold' => null])->assertOk()->assertJsonPath('data.payout_approval_threshold', null);
    }

    /**
     * VERIF-594 passe 3, P3-1 — refuser une restitution partielle annule sa facture de retenue :
     * sinon la restitution suivante en créait une seconde, et la retenue se facturait deux fois.
     */
    public function test_p3_1_a_refused_partial_refund_cancels_its_draft_retention_invoice(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);

        $first = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $this->postJson("/api/payouts/{$first->json('data.payout_id')}/cancel", ['reason' => 'Préparé par erreur'])->assertOk();
        $this->assertSame(InvoiceStatus::Cancelled, Invoice::query()->findOrFail($first->json('data.invoice_id'))->status);

        $second = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();

        $live = $this->liveRetentionInvoices($lease);
        $this->assertSame([$second->json('data.invoice_id')], $live->pluck('id')->all(), 'une seule facture de retenue vivante');
        $this->assertEquals(100000, (float) $live->sole()->total_amount);
        $this->assertSame(0, Invoice::query()->where('kind', InvoiceKind::CreditNote->value)->count(), 'un brouillon s\'annule sans avoir');
    }

    /** VERIF-594 passe 3, P3-1 — émise, la facture de retenue se contrepasse par un avoir. */
    public function test_p3_1_a_refused_partial_refund_credits_its_issued_retention_invoice(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);

        $first = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $invoiceId = $first->json('data.invoice_id');
        $this->postJson("/api/invoices/{$invoiceId}/send")->assertOk();
        $this->postJson("/api/payouts/{$first->json('data.payout_id')}/mark-failed", ['failed_reason' => 'numéro erroné'])->assertOk();

        $this->assertSame(InvoiceStatus::Cancelled, Invoice::query()->findOrFail($invoiceId)->status);
        $credit = Invoice::query()->where('kind', InvoiceKind::CreditNote->value)->sole();
        $this->assertSame($invoiceId, $credit->credited_invoice_id);
        $this->assertEquals(100000, (float) $credit->total_amount);

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $this->assertEquals(100000, (float) $this->liveRetentionInvoices($lease)->sole()->total_amount);
    }

    /** @return array{0: Lease, 1: User} */
    private function endedLeaseWithDeposit(int $deposit): array
    {
        $agency = $this->moneyAgency();
        $lease = $this->leaseOf($agency, $this->landlordOf($agency));
        $lease->forceFill(['status' => LeaseStatus::Terminated, 'deposit_amount' => $deposit])->save();
        $this->leasePayment($lease, (float) $lease->deposit_amount, LeasePaymentType::Deposit);

        return [$lease, $this->agencyAdmin($agency)];
    }

    /** @return Collection<int, Invoice> */
    private function liveRetentionInvoices(Lease $lease): Collection
    {
        return Invoice::query()
            ->where('invoiceable_type', Lease::class)->where('invoiceable_id', $lease->id)
            ->where('kind', InvoiceKind::Invoice->value)
            ->whereNotIn('status', [InvoiceStatus::Cancelled->value, InvoiceStatus::Void->value])
            ->get();
    }

    /**
     * VERIF-594 passe 3, P3-2 — la ligne `deposit_refund` d'une restitution se retrouve par son lien,
     * jamais par son montant : deux restitutions de 100 000, on annule la première, c'est SA ligne qui
     * échoue ; la seconde payée, sa ligne passe `paid`. (Passe 4 : la retenue de la première est
     * annulée par l'agence, sans quoi la caution est soldée — P4-2.)
     */
    public function test_p3_2_the_deposit_refund_line_is_found_by_its_link(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);

        $p1 = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'x'])->assertCreated();
        $this->postJson("/api/invoices/{$p1->json('data.invoice_id')}/cancel")->assertOk();
        $p2 = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'x'])->assertCreated();

        $this->postJson("/api/payouts/{$p1->json('data.payout_id')}/cancel", ['reason' => 'Préparé par erreur'])->assertOk();
        $this->assertSame(PaymentStatus::Failed, LeasePayment::query()->findOrFail($p1->json('data.payment_id'))->status);
        $this->assertSame(PaymentStatus::Pending, LeasePayment::query()->findOrFail($p2->json('data.payment_id'))->status);

        $this->postJson("/api/payouts/{$p2->json('data.payout_id')}/mark-processed", ['payment_method' => 'cash', 'notes' => 'remis en main propre'])
            ->assertOk()->assertJsonPath('data.status', 'completed');
        $line = LeasePayment::query()->findOrFail($p2->json('data.payment_id'));
        $this->assertSame(PaymentStatus::Paid, $line->status);
        $this->assertNotNull($line->paid_at);

        // Payée, la ligne reste une SORTIE : la clôture plateforme ne la compte pas comme un encaissement
        // à reverser à l'agence.
        $closed = app(PlatformPayoutService::class)->closePeriod($lease->agency, now(), $admin);
        $this->assertSame([], $closed['created']);
        $this->assertNull($line->fresh()->platform_payout_id);
    }

    /**
     * VERIF-594 passe 3, P3-3 — l'approbateur qui vient de vérifier un numéro ne le fixe pas en
     * approuvant : la destination qu'il fixe ne passerait sous les yeux de personne d'autre que le
     * payeur. Une destination vérifiée par un tiers, il la fixe.
     */
    public function test_p3_3_the_approver_does_not_set_a_destination_they_just_verified(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, null);
        $fresh = PayoutMethod::factory()->create(['user_id' => $landlord->id, 'is_default' => false]);
        $byThird = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subHour())
            ->create(['user_id' => $landlord->id, 'is_default' => false]);

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payout-methods/{$fresh->id}/verify")->assertOk();
        $this->postJson("/api/payouts/{$id}/approve", ['payout_method_id' => $fresh->id])
            ->assertForbidden()->assertJsonPath('code', 'payout.approver_verified_destination_recently');
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::query()->findOrFail($id)->status);

        $this->postJson("/api/payouts/{$id}/approve", ['payout_method_id' => $byThird->id])->assertOk()
            ->assertJsonPath('data.payout_method_id', $byThird->id);
    }

    /**
     * VERIF-594 passe 4, P4-1 — la facture de retenue PAYÉE survit à l'échec de la restitution : elle
     * est déduite du restituable. La restitution suivante rend ce qui reste, sans seconde facture.
     */
    public function test_p4_1_a_paid_retention_is_deducted_from_what_is_refunded_next(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);

        $first = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $invoiceId = $first->json('data.invoice_id');
        $this->postJson("/api/invoices/{$invoiceId}/send")->assertOk();
        $this->postJson("/api/invoices/{$invoiceId}/mark-paid", ['payment_method' => 'cash'])->assertOk();
        $this->postJson("/api/payouts/{$first->json('data.payout_id')}/mark-failed", ['failed_reason' => 'numéro erroné'])->assertOk();
        $this->assertSame(InvoiceStatus::Paid, Invoice::query()->findOrFail($invoiceId)->status);

        $this->assertEquals(300000, $this->getJson("/api/leases/{$lease->id}/deposit-refund")->json('data.deposit_remaining'));
        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 400_000])
            ->assertUnprocessable()->assertJsonPath('code', 'deposit_refund.exceeds_remaining');

        $second = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000])->assertCreated();
        $this->assertNull($second->json('data.invoice_id'));
        $this->assertSame([$invoiceId], $this->liveRetentionInvoices($lease)->pluck('id')->all(), 'une seule facture de retenue vivante');
        $this->assertSame([300000, 100000], $this->depositLedger($lease));
    }

    /**
     * VERIF-594 passe 4, P4-2 — une restitution partielle retient le reste : la caution est soldée. Une
     * seconde restitution partielle ne facture pas une retenue de plus, qui dépasserait la caution.
     */
    public function test_p4_2_a_partial_refund_retains_the_rest_and_closes_the_deposit(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'peinture'])->assertCreated()
            ->assertJsonPath('data.state.state', 'partial');
        $this->assertEquals(0, $this->getJson("/api/leases/{$lease->id}/deposit-refund")->json('data.deposit_remaining'));

        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 200_000, 'reason' => 'clés'])
            ->assertUnprocessable()->assertJsonPath('code', 'deposit_refund.already_refunded');
        $this->assertSame([100000, 300000], $this->depositLedger($lease));
    }

    /**
     * VERIF-594 passe 4, P4-2 — refuser la première restitution rend toute la caution restituable, et
     * la restitution du reste tombe juste : ce qui sort plus ce qui est retenu vaut la caution.
     */
    public function test_p4_2_refusing_the_first_refund_then_refunding_the_rest_matches_the_deposit(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);

        $first = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'peinture'])->assertCreated();
        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 200_000, 'reason' => 'clés']);
        $this->postJson("/api/payouts/{$first->json('data.payout_id')}/cancel", ['reason' => 'Préparé par erreur'])->assertOk();

        $rest = $this->getJson("/api/leases/{$lease->id}/deposit-refund")->json('data.deposit_remaining');
        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => $rest])->assertCreated();

        [$out, $retained] = $this->depositLedger($lease);
        $this->assertSame(400000, $out + $retained, 'sorti + retenu = la caution');
        $this->assertEquals(0, $lease->fresh()->deposit_remaining);
    }

    /**
     * VERIF-594 passe 4, P4-1/P4-2 — seule la retenue posée par une restitution se déduit : une autre
     * facture du bail (un loyer facturé, par exemple) ne réduit pas la caution à rendre.
     */
    public function test_p4_2_only_the_retention_invoices_are_deducted(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        Invoice::factory()->sent()->create([
            'invoiceable_type' => Lease::class, 'invoiceable_id' => $lease->id, 'agency_id' => $lease->agency_id,
            'subtotal' => 50_000, 'total_amount' => 50_000,
        ]);
        $this->actingWithStepUp($admin);

        $this->assertEquals(400000, $this->getJson("/api/leases/{$lease->id}/deposit-refund")->json('data.deposit_remaining'));
        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $this->assertEquals(0, $lease->fresh()->deposit_remaining);
        $this->assertEquals(100000, $lease->fresh()->liveDepositRetention());
    }

    /**
     * VERIF-594 passe 4, P4-3 — P3-3 se juge sur la destination FIXÉE, citée ou non : l'approbateur qui
     * a vérifié la destination par défaut, puis approuve sans la citer, la fixe tout autant.
     */
    public function test_p4_3_the_approver_does_not_approve_the_default_destination_they_just_verified(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver] = $this->fourEyesAgency();
        $default = PayoutMethod::factory()->create(['user_id' => $landlord->id, 'is_default' => true]);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payout-methods/{$default->id}/verify")->assertOk();

        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, null);
        $this->assertSame($default->id, Payout::query()->findOrFail($id)->payout_method_id);

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")
            ->assertForbidden()->assertJsonPath('code', 'payout.approver_verified_destination_recently');
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::query()->findOrFail($id)->status);
    }

    /**
     * VERIF-594 passe 4, P4-3 — le préparateur cite un numéro que l'approbateur vient de vérifier :
     * l'approbation, sans rien citer, le fixerait. Refusée.
     */
    public function test_p4_3_the_approver_does_not_approve_a_cited_destination_they_just_verified(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver] = $this->fourEyesAgency();
        PayoutMethod::factory()->create(['user_id' => $landlord->id, 'is_default' => true]);
        $fresh = PayoutMethod::factory()->create(['user_id' => $landlord->id, 'is_default' => false]);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payout-methods/{$fresh->id}/verify")->assertOk();

        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $fresh);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")
            ->assertForbidden()->assertJsonPath('code', 'payout.approver_verified_destination_recently');

        // Passé le délai, la règle se lève.
        $this->travel(25)->hours();
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk()->assertJsonPath('data.payout_method_id', $fresh->id);
    }

    /**
     * VERIF-594 passe 4, P4-4 — la retenue réglée pendant que sa restitution échoue : l'échec juge la
     * facture sur la ligne verrouillée et la laisse payée (P4-1 la déduit), au lieu d'échouer en entier
     * sur un `invoice.cannot_cancel` qui parle d'une facture. La course est rejouée sur ce que l'échec
     * lit : le règlement concurrent se pose juste APRÈS une lecture sans verrou de la facture
     * (l'instance lue est alors périmée), ou juste AVANT une lecture verrouillée (il l'a précédée — sous
     * le verrou, il ne pourrait que l'attendre).
     */
    public function test_p4_4_a_retention_paid_meanwhile_does_not_fail_the_failed_refund(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $invoiceId = (int) $refund->json('data.invoice_id');
        $this->postJson("/api/invoices/{$invoiceId}/send")->assertOk();

        $paid = false;
        $payMeanwhile = function (string $sql, array $bindings) use (&$paid, $invoiceId): void {
            if ($paid || ! str_contains($sql, 'from "invoices"') || ! in_array($invoiceId, $bindings)) {
                return;
            }
            $paid = true;
            DB::table('invoices')->where('id', $invoiceId)->update(['status' => InvoiceStatus::Paid->value]);
        };
        DB::beforeExecuting(function (string $sql, array $bindings) use ($payMeanwhile): void {
            if (str_contains($sql, 'for update')) {
                $payMeanwhile($sql, $bindings);
            }
        });
        DB::listen(function (QueryExecuted $query) use ($payMeanwhile): void {
            if (! str_contains($query->sql, 'for update')) {
                $payMeanwhile($query->sql, $query->bindings);
            }
        });

        $this->postJson("/api/payouts/{$refund->json('data.payout_id')}/mark-failed", ['failed_reason' => 'numéro erroné'])
            ->assertOk()->assertJsonPath('data.status', 'failed');

        $this->assertTrue($paid, 'le règlement concurrent a eu lieu');
        $this->assertSame(InvoiceStatus::Paid, Invoice::query()->findOrFail($invoiceId)->status);
        $this->assertSame(0, Invoice::query()->where('kind', InvoiceKind::CreditNote->value)->count());
        $this->assertEquals(300000, $lease->fresh()->deposit_remaining);
    }

    /**
     * VERIF-594 passe 4, P4-5 — une caution rendue n'est pas un encaissement. Payée, sa ligne
     * `deposit_refund` passe `paid` (P3-2) : ni le revenu de l'agence, ni le flux du bailleur, ni le
     * revenu de la plateforme ne la comptent, et un crédit du relevé ne lui est pas apparié.
     */
    public function test_p4_5_a_refunded_deposit_is_not_revenue(): void
    {
        Notification::fake();
        $this->travelTo('2026-10-08 10:00:00');
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $payer = $this->agencyAdmin($lease->agency);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $this->actingWithStepUp($payer);
        $this->postJson("/api/payouts/{$refund->json('data.payout_id')}/mark-processed", ['payment_method' => 'cash', 'notes' => 'remis en main propre'])
            ->assertOk()->assertJsonPath('data.status', 'completed');
        $this->assertSame(PaymentStatus::Paid, LeasePayment::query()->findOrFail($refund->json('data.payment_id'))->status);

        $this->actingWithStepUp($admin);
        $agency = $this->getJson('/api/dashboard/agency?include=timeseries&months=1')->assertOk();
        $this->assertEquals(0, $agency->json('data.finance.revenue_month'));
        $this->assertEquals([0], $agency->json('timeseries.revenue'));

        $this->actingAs(User::query()->findOrFail($lease->landlord_id));
        $owner = $this->getJson('/api/dashboard/owner?include=timeseries&months=1')->assertOk();
        $this->assertEquals(0, $owner->json('data.finance.cashflow_month'));
        $this->assertEquals([0], $owner->json('timeseries.cashflow'));

        $this->actingAsRole('super_admin');
        $this->assertEquals(0, $this->getJson('/api/admin/system/metrics')->assertOk()->json('data.revenue.platform_total_paid'));

        $statement = BankStatement::factory()->create([
            'agency_id' => $lease->agency_id, 'uploaded_by' => $admin->id, 'status' => BankStatementStatus::ReadyForReview,
        ]);
        $credit = BankStatementLine::factory()->create([
            'bank_statement_id' => $statement->id, 'direction' => BankStatementLineDirection::Credit,
            'amount' => 300_000, 'currency' => 'XOF', 'posted_at' => '2026-10-08', 'reference' => null, 'counterparty' => null,
        ]);
        $this->assertNull(app(ReconciliationMatcher::class)->suggestFor($credit), 'un crédit ne s\'apparie pas à une caution rendue');

        // Ni dans le point de comparaison à J-30 : sans autre encaissement, il n'y en a pas.
        $this->travel(31)->days();
        $this->getJson('/api/admin/system/metrics')->assertOk()->assertJsonMissingPath('data.trend.previous.revenue_platform_total_paid');
    }

    /**
     * VERIF-594 passe 4, P4-7 — la ligne `deposit_refund` est ce que l'agence DOIT au locataire, pas
     * une échéance qu'il doit : restée en attente au-delà de son échéance (les quatre yeux peuvent
     * l'allonger), elle ne porte ni pénalité de retard ni relance, et ne se règle pas en ligne.
     */
    public function test_p4_7_a_pending_deposit_refund_is_not_a_tenant_due(): void
    {
        Notification::fake();
        $this->travelTo('2026-10-08 10:00:00');
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $lease->agency->forceFill(['payout_approval_threshold' => 0])->save();
        $lease->forceFill(['late_fee_percent' => 5, 'late_fee_grace_days' => 0])->save();
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 400_000])->assertCreated();
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::query()->findOrFail($refund->json('data.payout_id'))->status);
        $line = LeasePayment::query()->findOrFail($refund->json('data.payment_id'));

        foreach (['2026-11-04', '2026-11-08', '2026-11-14', '2026-11-15'] as $day) {
            $this->travelTo("{$day} 10:00:00");
            app()->call([new SendLeasePaymentReminders, 'handle']);
            app()->call([new ApplyLateFeesJob, 'handle']);
        }

        $line->refresh();
        $this->assertSame(PaymentStatus::Pending, $line->status);
        $this->assertNull($line->late_fee_amount);
        $this->assertNull($line->late_fee_applied_at);
        $this->assertSame([], array_filter(array_keys($line->metadata ?? []), fn (string $k) => str_starts_with($k, 'reminder_')));
        $this->assertFalse(app(PaymentGatewayService::class)->isPayable($line));
    }

    /**
     * VERIF-594 passe 4, P4-7 — la ligne `deposit_refund` se règle par son reversement, jamais à la
     * main : marquée payée, son refus la laissait `paid` et la restitution suivante en créait une
     * seconde.
     */
    public function test_p4_7_a_deposit_refund_line_is_not_marked_paid_by_hand(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 400_000])->assertCreated();

        $this->postJson("/api/lease-payments/{$refund->json('data.payment_id')}/mark-paid", ['payment_method' => 'cash'])
            ->assertUnprocessable()->assertJsonPath('code', 'lease_payment.deposit_refund_paid_by_payout');
        $this->assertSame(PaymentStatus::Pending, LeasePayment::query()->findOrFail($refund->json('data.payment_id'))->status);
    }

    /**
     * VERIF-594 passe 4 (mutation M9 de la passe 3) — le refus d'une restitution ne fait échouer que
     * sa ligne encore `pending` : une ligne déjà réglée reste réglée.
     */
    public function test_p4_7_the_refusal_only_fails_a_pending_line(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 400_000])->assertCreated();
        LeasePayment::query()->whereKey($refund->json('data.payment_id'))->update(['status' => PaymentStatus::Paid->value, 'paid_at' => now()]);

        $this->postJson("/api/payouts/{$refund->json('data.payout_id')}/cancel", ['reason' => 'Préparé par erreur'])->assertOk();

        $this->assertSame(PaymentStatus::Paid, LeasePayment::query()->findOrFail($refund->json('data.payment_id'))->status);
    }

    /**
     * VERIF-594 passe 5, P5-1 — approuver d'abord, vérifier ensuite contournait P3-3 et P4-3 : la
     * destination non vérifiée citée à la préparation était figée sans contrôle, puis l'approbateur la
     * vérifiait, et le préparateur la payait aussitôt. La destination figée à l'approbation, citée ou
     * non, est vérifiée pour l'agence, sinon 422.
     */
    public function test_p5_1_the_approval_does_not_freeze_an_unverified_destination(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver] = $this->fourEyesAgency();
        $fresh = PayoutMethod::factory()->create(['user_id' => $landlord->id, 'is_default' => true]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $fresh);

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")
            ->assertUnprocessable()->assertJsonPath('code', 'payout.unverified_destination');
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::query()->findOrFail($id)->status);

        // Vérifiée ensuite par l'approbateur lui-même : P4-3 la refuse encore.
        $this->postJson("/api/payout-methods/{$fresh->id}/verify")->assertOk();
        $this->postJson("/api/payouts/{$id}/approve")
            ->assertForbidden()->assertJsonPath('code', 'payout.approver_verified_destination_recently');
    }

    /**
     * VERIF-594 passe 5, P5-1 — la destination vérifiée par un tiers à la préparation, dont le bailleur
     * change le numéro avant l'approbation, a perdu sa vérification : l'approbation la refuse.
     */
    public function test_p5_1_a_destination_changed_before_the_approval_is_refused(): void
    {
        Notification::fake();
        [$agency, $landlord, $issuer, $approver, $agent] = $this->fourEyesAgency();
        $destination = PayoutMethod::factory()->verifiedFor($agency, $agent, now()->subDays(2))
            ->create(['user_id' => $landlord->id, 'is_default' => true]);
        $id = $this->awaitingPayoutTo($agency, $landlord, $issuer, $destination);

        $this->actingWithStepUp($landlord);
        $this->patchJson("/api/me/payout-methods/{$destination->id}", ['account_identifier' => '+221770009999'])->assertOk();
        $this->assertFalse($destination->fresh()->isVerifiedFor($agency->id));

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")
            ->assertUnprocessable()->assertJsonPath('code', 'payout.unverified_destination');
    }

    /**
     * VERIF-594 passe 5, P5-2 — une caution rendue ne se rapproche pas À LA MAIN d'un crédit du
     * relevé : la recherche ne la propose pas, et la confirmation la refuse (422, mauvais sens). Son
     * débit se rapproche de son reversement, jamais de sa ligne.
     */
    public function test_p5_2_a_refunded_deposit_is_not_matched_by_hand(): void
    {
        Notification::fake();
        $this->travelTo('2026-10-08 10:00:00');
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $payer = $this->agencyAdmin($lease->agency);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $this->actingWithStepUp($payer);
        $this->postJson("/api/payouts/{$refund->json('data.payout_id')}/mark-processed", ['payment_method' => 'cash', 'notes' => 'remis en main propre'])->assertOk();
        $line = LeasePayment::query()->findOrFail($refund->json('data.payment_id'));

        $found = app(PaymentSearchService::class)->search($lease->agency, (string) $line->reference_number, 300000.0, 20, BankStatementLineDirection::Credit);
        $this->assertSame([], $found->where('type', 'lease_payment')->pluck('id')->all());

        $statement = BankStatement::factory()->create([
            'agency_id' => $lease->agency_id, 'uploaded_by' => $admin->id, 'status' => BankStatementStatus::ReadyForReview,
        ]);
        $credit = BankStatementLine::factory()->create([
            'bank_statement_id' => $statement->id, 'direction' => BankStatementLineDirection::Credit,
            'amount' => 300_000, 'currency' => 'XOF', 'posted_at' => '2026-10-08', 'reference' => null, 'counterparty' => null,
        ]);
        $this->actingWithStepUp($admin);
        $this->postJson("/api/bank-statement-lines/{$credit->id}/match", ['payment_type' => 'lease_payment', 'payment_id' => $line->id])
            ->assertUnprocessable()->assertJsonValidationErrors(['payment_type']);
        $this->assertNull($line->fresh()->bank_reconciled_at);
    }

    /**
     * VERIF-594 passe 5, P5-3 — une caution rendue, payée, ne donne pas de « Quittance de loyer » :
     * le document attesterait que le locataire a payé ce que l'agence lui a rendu.
     */
    public function test_p5_3_a_refunded_deposit_gives_no_rent_receipt(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $payer = $this->agencyAdmin($lease->agency);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $this->actingWithStepUp($payer);
        $this->postJson("/api/payouts/{$refund->json('data.payout_id')}/mark-processed", ['payment_method' => 'cash', 'notes' => 'remis en main propre'])->assertOk();
        $line = LeasePayment::query()->findOrFail($refund->json('data.payment_id'));
        $this->assertSame(PaymentStatus::Paid, $line->status);

        $this->actingWithStepUp($admin);
        $this->getJson("/api/leases/{$lease->id}/receipts/{$line->id}/pdf")
            ->assertUnprocessable()->assertJsonPath('code', 'lease_payment.receipt_not_a_payment');
        $this->assertFalse((new LeasePaymentResource($line))->toArray(request())['receipt_available']);
    }

    /**
     * VERIF-594 passe 5, P5-4 — une retenue émise passe `overdue` d'elle-même à son échéance : elle
     * reste retenue, et la caution reste soldée. Sans `overdue` dans la retenue vivante, la seule
     * échéance rouvrait P4-2.
     */
    public function test_p5_4_an_overdue_retention_still_closes_the_deposit(): void
    {
        Notification::fake();
        [$lease, $admin] = $this->endedLeaseWithDeposit(400_000);
        $this->actingWithStepUp($admin);
        $refund = $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'peinture'])->assertCreated();
        $invoiceId = $refund->json('data.invoice_id');
        $this->postJson("/api/invoices/{$invoiceId}/send")->assertOk();

        $this->travel(45)->days();
        app(OverdueReminderService::class)->sendForAgency((int) $lease->agency_id, now());
        $this->assertSame(InvoiceStatus::Overdue, Invoice::query()->findOrFail($invoiceId)->status);

        $this->assertEquals(0, $lease->fresh()->deposit_remaining);
        $this->actingWithStepUp($admin);
        $this->postJson("/api/leases/{$lease->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'clés'])
            ->assertUnprocessable()->assertJsonPath('code', 'deposit_refund.already_refunded');
        $this->assertSame([300000, 100000], $this->depositLedger($lease));
    }

    /**
     * Le grand livre d'une caution : ce qui sort vers le locataire (restitutions ni refusées ni
     * échouées), et ce qui est retenu (factures de retenue vivantes).
     *
     * @return array{0: int, 1: int}
     */
    private function depositLedger(Lease $lease): array
    {
        $out = Payout::query()->where('lease_id', $lease->id)->where('payee_role', 'tenant')
            ->whereNotIn('status', [PayoutStatus::Cancelled->value, PayoutStatus::Failed->value])->sum('net_amount');

        return [(int) $out, (int) $this->liveRetentionInvoices($lease)->sum(fn (Invoice $i) => (float) $i->total_amount)];
    }
}
