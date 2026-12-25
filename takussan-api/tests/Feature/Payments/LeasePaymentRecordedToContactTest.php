<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\SendDeferredSmsJob;
use App\Models\Enums\PaymentStatus;
use App\Models\NotificationPreference;
use App\Notifications\CodedNotification;
use App\Services\Model\LeasePaymentService;
use App\Services\Payments\LeasePaymentLinkService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Support\EnvoisParCode;
use Tests\Support\FakeSmsRouter;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-1002 (P48.02) — le paiement enregistré par l'agence (`markPaid`) prévient le locataire SANS
 * COMPTE sur son téléphone, avec le lien `/pay/{jeton}` de sa quittance, comme le paiement en
 * ligne (TCK-602). Un compte, lui, le lit dans son espace : ni lien porteur, ni canal mobile neuf.
 */
class LeasePaymentRecordedToContactTest extends TestCase
{
    use EnvoisParCode, LeaseDueFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        config()->set('app.frontend_url', 'https://front.test');
    }

    public function test_a_tenant_without_account_receives_the_recorded_payment_with_its_receipt_link(): void
    {
        $ctx = $this->leaseDue();
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => '+221771234567'])->save();

        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);

        $this->assertSame(PaymentStatus::Paid, $ctx['payment']->fresh()->status);
        $envois = self::envoisALaDemande(NotificationCode::LeasePaymentRecorded);
        $this->assertCount(1, $envois);
        [$notification, $channels] = $envois->first();
        $this->assertSame(app(LeasePaymentLinkService::class)->urlFor($ctx['payment']->fresh(), locale: 'fr'), $notification->params['receipt_url']);
        $this->assertStringStartsWith('https://front.test/fr/pay/', $notification->params['receipt_url']);
        $this->assertContains('sms', $channels);
    }

    /**
     * TCK-1342 (P132.01) — un paiement saisi après coup, avec une date effective vieille de plus de
     * 30 jours : le lien envoyé doit ouvrir la quittance, et sa fenêtre court depuis l'enregistrement.
     */
    public function test_a_payment_recorded_late_sends_a_receipt_link_that_still_opens(): void
    {
        $ctx = $this->leaseDue();
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => '+221771234567'])->save();

        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), ['paid_at' => now()->subDays(40)->toDateString()], $ctx['agent']);

        $envois = self::envoisALaDemande(NotificationCode::LeasePaymentRecorded);
        $this->assertCount(1, $envois);
        $token = Str::afterLast($envois->first()[0]->params['receipt_url'], '/pay/');
        $links = app(LeasePaymentLinkService::class);
        $this->assertSame($ctx['payment']->id, $links->resolve($token)->lease_payment_id);

        $this->travel(29)->days();
        $this->assertSame($ctx['payment']->id, $links->resolve($token)->lease_payment_id);

        $this->travel(2)->days();
        try {
            $links->resolve($token);
            $this->fail('Le lien de quittance doit se fermer 30 jours après l\'enregistrement.');
        } catch (HttpException $e) {
            $this->assertSame(410, $e->getStatusCode());
        }
    }

    /**
     * P325.07 (TCK-3767, décision du porteur) — payé la veille de la fin du lien déjà envoyé : le même lien laisse lire la
     * quittance trente jours pleins. Mort AVANT le paiement, il ne revit pas : la quittance part sous un lien neuf.
     */
    public function test_a_payment_near_the_end_of_the_link_keeps_the_receipt_readable_thirty_full_days(): void
    {
        $ctx = $this->leaseDue(payment: ['due_date' => now()->toDateString()]);
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => '+221771111111'])->save();
        $links = app(LeasePaymentLinkService::class);
        $jeton = fn (string $url): string => substr($url, -43);
        $envoye = $jeton($links->urlFor($ctx['payment']));

        $this->travel(59)->days();
        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);
        $this->assertSame($envoye, $jeton($links->urlFor($ctx['payment']->fresh())), 'le lien du SMS est celui que le locataire a déjà');

        $this->travel(29)->days();
        $this->getJson("/api/pay/{$envoye}")->assertOk()->assertJsonPath('data.status', 'paid');
        $this->travel(2)->days();
        $this->getJson("/api/pay/{$envoye}")->assertStatus(410);
    }

    public function test_a_link_dead_before_the_payment_does_not_come_back_to_life(): void
    {
        $ctx = $this->leaseDue(payment: ['due_date' => now()->toDateString()]);
        $links = app(LeasePaymentLinkService::class);
        $mort = substr($links->urlFor($ctx['payment']), -43);

        $this->travel(62)->days();
        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);

        $this->getJson("/api/pay/{$mort}")->assertStatus(410);
        $this->assertNotSame($mort, substr($links->urlFor($ctx['payment']->fresh()), -43));
    }

    /**
     * TCK-1344 (P132.05) — le lien porte la langue dans laquelle le SMS est parti : la page s'ouvre
     * dans cette langue, pas dans celle du téléphone qui l'ouvre.
     */
    public function test_the_receipt_link_carries_the_language_of_the_sms(): void
    {
        $ctx = $this->leaseDue();
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => '+221771234567', 'locale' => 'en'])->save();

        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);

        [$notification] = self::envoisALaDemande(NotificationCode::LeasePaymentRecorded)->sole();
        $this->assertMatchesRegularExpression('#^https://front\.test/en/pay/[A-Za-z0-9_-]{43}$#', $notification->params['receipt_url']);
    }

    /**
     * TCK-1346 (P132.04) — le SMS de quittance porte de quoi relire son lien au matin : reporté par
     * les heures calmes, il n'est pas envoyé si l'agence a régénéré le lien pendant la nuit.
     */
    public function test_a_deferred_receipt_sms_is_dropped_when_its_link_was_regenerated_overnight(): void
    {
        $ctx = $this->leaseDue();
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => '+221771234567'])->save();
        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);
        [$notification] = self::envoisALaDemande(NotificationCode::LeasePaymentRecorded)->sole();
        $sms = FakeSmsRouter::install();
        $context = ['deferred_guard' => $notification->deferredSmsGuard];

        app()->call([new SendDeferredSmsJob(['+221771234567'], 'quittance', $context), 'handle']);
        $this->assertCount(1, $sms->sent);

        app(LeasePaymentLinkService::class)->regenerate($ctx['payment']->fresh());
        app()->call([new SendDeferredSmsJob(['+221771234567'], 'quittance', $context), 'handle']);
        $this->assertCount(1, $sms->sent);
    }

    public function test_a_tenant_with_account_receives_it_on_the_account_without_the_bearer_link(): void
    {
        $ctx = $this->leaseDue();
        // Un compte qui a tout pour recevoir un SMS de ce code (numéro vérifié, interrupteur
        // allumé) : le paiement enregistré n'en ouvre pas un neuf vers lui.
        $ctx['tenant']->forceFill(['phone' => '+221771234568', 'phone_verified_at' => now()])->save();
        NotificationPreference::query()->updateOrCreate(['user_id' => $ctx['tenant']->id, 'event_type' => 'lease_payment_received', 'channel' => 'sms'], ['enabled' => true]);

        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);

        $this->assertSame(1, self::nombreDEnvois($ctx['tenant'], NotificationCode::LeasePaymentRecorded));
        $this->assertCount(0, self::envoisALaDemande(NotificationCode::LeasePaymentRecorded));
        Notification::assertSentTo($ctx['tenant'], CodedNotification::class, function ($n, array $channels) {
            return $n->code === NotificationCode::LeasePaymentRecorded
                && ! array_key_exists('receipt_url', $n->params)
                && array_intersect($channels, ['sms', 'whatsapp']) === [];
        });
    }

    public function test_a_tenant_without_account_nor_phone_receives_nothing(): void
    {
        $ctx = $this->leaseDue();
        $ctx['lease']->tenant->forceFill(['user_id' => null, 'phone' => null, 'email' => null])->save();

        app(LeasePaymentService::class)->markPaid($ctx['payment']->fresh(), [], $ctx['agent']);

        $this->assertCount(0, self::envoisALaDemande(NotificationCode::LeasePaymentRecorded));
    }
}
