<?php

namespace App\Services\Payments\Drivers;

use App\Contracts\Payments\PaymentDriverContract;
use App\Models\Integration;
use App\Services\Payments\Dto\CheckoutSession;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\PaymentStatus;
use App\Services\Webhooks\CorpsDeWebhook;
use App\Support\Logging\ProviderResponseContext;
use App\Support\Logging\SafeExceptionContext;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Orange Money Merchant API driver (Senegal).
 *
 * Reference: https://developer.orange.com/apis/om-webpay/
 *
 *   POST https://api.orange.com/oauth/v3/token          (Basic client_id:client_secret,
 *        grant_type=client_credentials)                → { access_token, expires_in }
 *   POST https://api.orange.com/orange-money-webpay/dev/v1/webpayment
 *   Authorization: Bearer {access_token}
 *
 * TCK-602 (ADR-0051 §3) — le jeton d'accès de la passerelle d'Orange vit une heure : stocké dans
 * l'intégration, il la cassait en silence à la première expiration. Le pilote l'obtient par
 * `client_id` / `client_secret` — le même flux que le pilote SMS d'Orange (`OrangeSmsDriver`, même
 * passerelle `api.orange.com`) — et le garde en cache jusqu'à `expires_in` moins une marge.
 *   { "merchant_key": "...", "currency": "OUV", "order_id": "...", "amount": 1000, "return_url": "...", "cancel_url": "...", "notif_url": "..." }
 *
 * Webhook signature: header `X-OM-Signature: <hmac_sha256(secret, body)>` (hex).
 */
class OrangeMoneyDriver implements PaymentDriverContract
{
    /**
     * TCK-602 (ADR-0051 §3) — les identifiants que ce pilote LIT. Chacun est un champ `required`
     * du schéma de son fournisseur (`PaymentDriverCredentialsTest`), et une intégration à qui il en
     * manque un n'est pas proposée au payeur (`PaymentGatewayService::availableProviders`).
     *
     * @var list<string>
     */
    public const CREDENTIAL_KEYS = ['client_id', 'client_secret', 'merchant_key', 'webhook_secret'];

    public const PROVIDER = 'orange_money';

    public function __construct(protected Integration $integration) {}

    public function initiate(Model $payment, int $amountCents, string $currency, array $meta = []): CheckoutSession
    {
        $merchantKey = $this->credential('merchant_key');
        $accessToken = $this->accessToken();

        // OM amounts are in major units (XOF integer). Cents → integer XOF.
        $amount = (int) round($amountCents / 100);

        // TCK-293 (ADR-0046 §4) — la notification revient sur l'URL de CETTE intégration : son
        // jeton désigne l'intégration, dont le secret vérifiera la signature. Aucun appelant ne la
        // remplace.
        $notifUrl = $this->integration->webhookUrl();
        abort_code_if($notifUrl === null, 500, 'payment.webhook_endpoint_missing');

        $payload = [
            'merchant_key' => $merchantKey,
            'currency' => strtoupper($currency) === 'XOF' ? 'OUV' : strtoupper($currency),
            'order_id' => (string) $payment->getKey().'-'.now()->getTimestampMs(),
            'amount' => $amount,
            'return_url' => $meta['return_url'] ?? config('app.frontend_url').'/app/payments/return?status=success',
            'cancel_url' => $meta['cancel_url'] ?? config('app.frontend_url').'/app/payments/return?status=failed',
            'notif_url' => $notifUrl,
            'lang' => 'fr',
            'reference' => 'TKS-'.$payment->getKey(),
        ];

        $response = $this->reach('checkout', fn () => Http::withToken($accessToken)
            ->acceptJson()
            ->asJson()
            ->connectTimeout(5)
            ->timeout(20)
            ->post($this->baseUrl().'/orange-money-webpay/v1/webpayment', $payload));

        if (! $response->successful()) {
            Log::warning('[orange-money] checkout failed', ProviderResponseContext::of($response));
            abort_code(502, 'payment.provider_unavailable');
        }

        $data = $response->json();
        $checkoutUrl = (string) ($data['payment_url'] ?? '');
        $transactionId = (string) ($data['pay_token'] ?? $data['notif_token'] ?? '');
        abort_code_if($checkoutUrl === '' || $transactionId === '', 502, 'payment.provider_invalid_response');

        return new CheckoutSession(
            checkoutUrl: $checkoutUrl,
            transactionId: $transactionId,
            provider: self::PROVIDER,
            rawPayload: is_array($data) ? $data : [],
        );
    }

    public function verify(string $externalId): PaymentStatus
    {
        $accessToken = $this->accessToken();

        $response = $this->reach('verify', fn () => Http::withToken($accessToken)
            ->acceptJson()
            ->connectTimeout(5)
            ->timeout(15)
            ->retry(2, 200, throw: false)
            ->get($this->baseUrl().'/orange-money-webpay/v1/transactionstatus', [
                'pay_token' => $externalId,
            ]));

        if (! $response->successful()) {
            Log::warning('[orange-money] verify failed', ProviderResponseContext::of($response));
            abort_code(502, 'payment.provider_unavailable');
        }
        $data = $response->json();
        $status = match (strtoupper((string) ($data['status'] ?? ''))) {
            'SUCCESS', 'SUCCESSFULL' => PaymentStatus::SUCCESS,
            'FAILED', 'EXPIRED' => PaymentStatus::FAILED,
            default => PaymentStatus::PENDING,
        };

        return new PaymentStatus($status, $externalId, is_array($data) ? $data : []);
    }

    /** Ce fournisseur n'offre pas de fermer une session ouverte (ADR-0160, point 7). */
    public function expire(string $externalId): bool
    {
        return false;
    }

    public function handleWebhook(Request $request): PaymentEvent
    {
        $secret = $this->credential('webhook_secret');
        $signature = (string) $request->header('X-OM-Signature', '');

        $expected = hash_hmac('sha256', $request->getContent(), $secret);
        abort_code_unless($signature !== '' && hash_equals($expected, $signature), 401, 'webhook.signature_invalid');
        CorpsDeWebhook::exigerLisible($request);

        $payload = $request->all();
        $transactionId = (string) ($payload['pay_token'] ?? $payload['txnid'] ?? '');
        abort_code_if($transactionId === '', 422, 'webhook.transaction_id_missing');

        $status = strtoupper((string) ($payload['status'] ?? ''));
        $type = match ($status) {
            'SUCCESS', 'SUCCESSFULL' => PaymentEvent::TYPE_PAID,
            'FAILED', 'EXPIRED' => PaymentEvent::TYPE_FAILED,
            'REFUNDED' => PaymentEvent::TYPE_REFUNDED,
            default => PaymentEvent::TYPE_PENDING,
        };

        return new PaymentEvent(self::PROVIDER, $type, $transactionId, [
            'amount' => $payload['amount'] ?? null,
            'currency' => $payload['currency'] ?? null,
            'om_status' => $status,
        ]);
    }

    /**
     * P98.10 (TCK-1176) — la clé du jeton en cache, partagée avec
     * `ForgetOrangeMoneyOAuthToken`, qui l'oublie à la rotation des identifiants.
     */
    public static function oauthTokenCacheKey(int $integrationId): string
    {
        return 'payments:orange_money:oauth_token:'.$integrationId;
    }

    /**
     * Le jeton OAuth de la passerelle d'Orange, en cache par intégration. Un échec d'obtention est
     * un fournisseur indisponible (502) : son corps reste au journal du serveur, sans les
     * identifiants.
     */
    protected function accessToken(): string
    {
        $key = self::oauthTokenCacheKey((int) $this->integration->getKey());
        $cached = Cache::get($key);
        if (is_string($cached) && $cached !== '') {
            return $cached;
        }

        $response = $this->reach('oauth', fn () => Http::asForm()
            ->acceptJson()
            ->withBasicAuth($this->credential('client_id'), $this->credential('client_secret'))
            ->connectTimeout(5)
            ->timeout(15)
            ->post((string) config('payments.orange_money.oauth_token_url'), ['grant_type' => 'client_credentials']));

        $token = (string) ($response->json('access_token') ?? '');
        if (! $response->successful() || $token === '') {
            Log::warning('[orange-money] oauth failed', ProviderResponseContext::of($response));
            abort_code(502, 'payment.provider_unavailable');
        }

        $margin = (int) config('payments.orange_money.oauth_token_safety_margin_seconds', 60);
        Cache::put($key, $token, max(30, (int) ($response->json('expires_in') ?? 3600) - $margin));

        return $token;
    }

    /**
     * TCK-1021 (P65.03) — un fournisseur qui ne répond pas (délai dépassé, connexion refusée) est
     * indisponible, comme celui qui répond en erreur : 502 `payment.provider_unavailable`, et non
     * une `ConnectionException` qui sort du pilote en 500. Le journal n'en garde que la forme sûre :
     * son message recopie l'URL appelée.
     *
     * @param  Closure(): Response  $call
     */
    private function reach(string $step, Closure $call): Response
    {
        try {
            return $call();
        } catch (ConnectionException $e) {
            Log::warning('[orange-money] '.$step.' unreachable', SafeExceptionContext::of($e));
            abort_code(502, 'payment.provider_unavailable');
        }
    }

    protected function baseUrl(): string
    {
        return rtrim((string) ($this->integration->credentials['base_url'] ?? 'https://api.orange.com'), '/');
    }

    protected function credential(string $key): string
    {
        $creds = $this->integration->credentials ?? [];
        $value = is_array($creds) ? ($creds[$key] ?? null) : null;
        // TCK-602 — le nom de la clé manquante ne sort pas : il reste au journal du serveur.
        if (empty($value)) {
            Log::warning('[payments] integration credential missing', ['integration_id' => $this->integration->getKey(), 'credential' => $key]);
            abort_code(500, 'payment.integration_misconfigured');
        }

        return (string) $value;
    }
}
