<?php

namespace App\Services\Payments\Drivers;

use App\Contracts\Payments\PaymentDriverContract;
use App\Models\Integration;
use App\Services\Payments\Dto\CheckoutSession;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\PaymentStatus;
use App\Services\Payments\PaymentDates;
use App\Services\Webhooks\CorpsDeWebhook;
use App\Support\Logging\ProviderResponseContext;
use App\Support\Logging\SafeExceptionContext;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Wave Business Checkout API driver.
 *
 * Reference: https://docs.wave.com/business#checkout
 *
 *   POST https://api.wave.com/v1/checkout/sessions
 *   Authorization: Bearer {api_key}
 *   { "amount": "1000", "currency": "XOF", "success_url": "...", "error_url": "...", "client_reference": "..." }
 *
 * Webhook signature: header `Wave-Signature: t=<unix>,v1=<hmacSha256(secret, t + body)>[,v1=…]`, sans séparateur
 */
class WaveDriver implements PaymentDriverContract
{
    /**
     * TCK-602 (ADR-0051 §3) — les identifiants que ce pilote LIT. Chacun est un champ `required`
     * du schéma de son fournisseur (`PaymentDriverCredentialsTest`), et une intégration à qui il en
     * manque un n'est pas proposée au payeur (`PaymentGatewayService::availableProviders`).
     *
     * @var list<string>
     */
    public const CREDENTIAL_KEYS = ['api_key', 'webhook_secret'];

    public const PROVIDER = 'wave';

    /**
     * TCK-890 (P39.05) — les seuls événements Wave qui agissent sur un payable.
     *
     * @var array<string, string>
     */
    public const EVENTS = [
        'checkout.session.completed' => PaymentEvent::TYPE_PAID,
        'checkout.session.payment_failed' => PaymentEvent::TYPE_FAILED,
    ];

    /** L'événement d'essai du tableau de bord Wave : 200, sans effet ni trace. */
    public const TEST_EVENT = 'test.test_event';

    /**
     * Documentés par Wave, sans lien avec un checkout : journalisés et ignorés, comme un nom inconnu.
     *
     * @var list<string>
     */
    public const IGNORED_EVENTS = ['merchant.payment_received', 'b2b.payment_received', 'b2b.payment_failed'];

    public function __construct(protected Integration $integration) {}

    public function initiate(Model $payment, int $amountCents, string $currency, array $meta = []): CheckoutSession
    {
        $apiKey = $this->credential('api_key');

        // Wave amounts are integers in the smallest currency unit. XOF is
        // already integer-only — the cents we receive are amount*100, so
        // dividing back avoids paying 100x the requested amount.
        $waveAmount = (int) round($amountCents / 100);

        $payload = [
            'amount' => (string) $waveAmount,
            'currency' => strtoupper($currency),
            'client_reference' => (string) $payment->getKey(),
            'success_url' => $meta['return_url'] ?? config('app.frontend_url').'/app/payments/return?status=success',
            'error_url' => $meta['cancel_url'] ?? config('app.frontend_url').'/app/payments/return?status=failed',
        ];

        $response = $this->reach('checkout', fn () => Http::withToken($apiKey)
            ->acceptJson()
            ->asJson()
            ->connectTimeout(5)
            ->timeout(20)
            ->post($this->baseUrl().'/v1/checkout/sessions', $payload));

        if (! $response->successful()) {
            Log::warning('[wave] checkout failed', ProviderResponseContext::of($response));
            abort_code(502, 'payment.provider_unavailable');
        }

        $data = $response->json();
        $checkoutUrl = $data['wave_launch_url'] ?? $data['url'] ?? '';
        $transactionId = (string) ($data['id'] ?? '');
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
        $apiKey = $this->credential('api_key');

        $response = $this->reach('verify', fn () => Http::withToken($apiKey)
            ->acceptJson()
            ->connectTimeout(5)
            ->timeout(15)
            ->retry(2, 200, throw: false)
            ->get($this->baseUrl().'/v1/checkout/sessions/'.$externalId));

        if (! $response->successful()) {
            Log::warning('[wave] verify failed', ProviderResponseContext::of($response));
            abort_code(502, 'payment.provider_unavailable');
        }
        $data = $response->json();
        $status = match ($data['payment_status'] ?? $data['status'] ?? null) {
            'succeeded', 'success', 'completed' => PaymentStatus::SUCCESS,
            'failed', 'cancelled' => PaymentStatus::FAILED,
            default => PaymentStatus::PENDING,
        };

        // `when_completed` date aussi une session EXPIRÉE (docs.wave.com/checkout) : lu sur un succès seulement.
        $providerAt = $status === PaymentStatus::SUCCESS ? PaymentDates::providerInstant($data['when_completed'] ?? null) : null;

        return new PaymentStatus($status, $externalId, is_array($data) ? $data : [], $providerAt);
    }

    /** `POST /v1/checkout/sessions/:id/expire` (docs.wave.com/checkout) : refusé pour une session déjà payée. */
    public function expire(string $externalId): bool
    {
        try {
            $response = Http::withToken($this->credential('api_key'))
                ->acceptJson()
                ->connectTimeout(5)
                ->timeout(15)
                ->post($this->baseUrl().'/v1/checkout/sessions/'.rawurlencode($externalId).'/expire');
        } catch (ConnectionException $e) {
            Log::warning('[wave] expire unreachable', SafeExceptionContext::of($e));

            return false;
        }

        if (! $response->successful()) {
            Log::warning('[wave] expire refused', ProviderResponseContext::of($response));
        }

        return $response->successful();
    }

    public function handleWebhook(Request $request): PaymentEvent
    {
        $secret = $this->credential('webhook_secret');
        $signature = (string) $request->header('Wave-Signature', '');

        $this->verifySignature($request->getContent(), $signature, $secret);
        CorpsDeWebhook::exigerLisible($request);

        $payload = $request->all();
        $eventType = (string) ($payload['type'] ?? '');
        $session = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $transactionId = (string) ($session['id'] ?? '');

        // TCK-890 (P39.05) — la table des événements, nom pour nom, relevée le 2026-10-18 sur
        // docs.wave.com/webhook. Le type se devinait par `str_contains` : un `refund.completed`
        // aurait soldé un payable ouvert. La page ne documente aucun événement de remboursement.
        $type = self::EVENTS[$eventType] ?? null;
        if ($type === null) {
            $documented = in_array($eventType, self::IGNORED_EVENTS, true);
            if ($eventType !== self::TEST_EVENT) {
                Log::log($documented ? 'info' : 'warning', '[wave] webhook event ignored', [
                    'integration_id' => $this->integration->getKey(),
                    'event' => $eventType,
                    'documented' => $documented,
                    'transaction_id' => $transactionId,
                ]);
            }

            return new PaymentEvent(self::PROVIDER, PaymentEvent::TYPE_IGNORED, $transactionId, ['event' => $eventType]);
        }

        abort_code_if($transactionId === '', 422, 'webhook.transaction_id_missing');

        return new PaymentEvent(self::PROVIDER, $type, $transactionId, [
            'amount' => $session['amount'] ?? null,
            'currency' => $session['currency'] ?? null,
            'event' => $eventType,
        ] + PaymentDates::reported($type === PaymentEvent::TYPE_PAID ? PaymentDates::providerInstant($session['when_completed'] ?? null) : null));
    }

    protected function verifySignature(string $rawBody, string $signature, string $secret): void
    {
        // TCK-4102 — docs.wave.com/webhook : `t=<unix>,v1=<hex>[,v1=<hex>…]`, où chaque `v1` vaut
        // hmac_sha256(secret, horodatage suivi du corps brut), SANS séparateur. Il y a un `v1` par
        // secret vivant : pendant une rotation, le nôtre peut être n'importe lequel.
        $timestamp = null;
        $provided = [];
        foreach (explode(',', $signature) as $segment) {
            [$k, $v] = array_pad(explode('=', trim($segment), 2), 2, null);
            if ($k === 't' && $v !== null && ctype_digit($v)) {
                $timestamp = $v;
            } elseif ($k === 'v1' && $v !== null) {
                $provided[] = $v;
            }
        }
        abort_code_if($timestamp === null || $provided === [], 401, 'webhook.signature_missing');

        $expected = hash_hmac('sha256', $timestamp.$rawBody, $secret);
        $valid = array_filter($provided, static fn (string $candidate): bool => hash_equals($expected, $candidate)) !== [];
        abort_code_unless($valid, 401, 'webhook.signature_invalid');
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
            Log::warning('[wave] '.$step.' unreachable', SafeExceptionContext::of($e));
            abort_code(502, 'payment.provider_unavailable');
        }
    }

    protected function baseUrl(): string
    {
        return rtrim((string) ($this->integration->credentials['base_url'] ?? 'https://api.wave.com'), '/');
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
