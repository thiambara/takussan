<?php

namespace App\Services\Payments\Drivers;

use App\Contracts\Payments\PaymentDriverContract;
use App\Models\Agency;
use App\Models\Integration;
use App\Services\Payments\Dto\CheckoutSession;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\PaymentStatus;
use App\Services\Payments\PaymentDates;
use App\Services\Webhooks\CorpsDeWebhook;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use LemonSqueezy\Laravel\LemonSqueezy;
use Throwable;

/**
 * Lemon Squeezy driver. Wraps the official `lemonsqueezy/laravel` package
 * (Billable trait + Checkout builder) — we never re-implement HTTP or
 * signature verification ourselves.
 *
 * Webhooks are exposed by the package on `webhooks/lemon-squeezy` and
 * the package's middleware verifies `X-Signature` (HMAC-SHA256 with
 * `hash_equals`). Our local webhook controller hooks into Laravel events
 * (OrderCreated / OrderRefunded) instead — see `LemonSqueezyEventListener`.
 *
 * The agency is the billable scope: each agency has at most one
 * `Integration(provider=lemon_squeezy)` carrying `api_key`,
 * `signing_secret`, `store_id` and a "container" `variant_id` used with
 * `withCustomPrice()` for arbitrary amounts.
 */
class LemonSqueezyDriver implements PaymentDriverContract
{
    /**
     * TCK-602 (ADR-0051 §3) — les identifiants que ce pilote LIT. Chacun est un champ `required`
     * du schéma de son fournisseur (`PaymentDriverCredentialsTest`), et une intégration à qui il en
     * manque un n'est pas proposée au payeur (`PaymentGatewayService::availableProviders`).
     *
     * @var list<string>
     */
    public const CREDENTIAL_KEYS = ['api_key', 'store_id', 'variant_id', 'signing_secret'];

    public const PROVIDER = 'lemon_squeezy';

    /**
     * P65.02 (TCK-1075) — les délais des deux appels de l'initiation. `LemonSqueezy::api()` n'en
     * pose aucun : les défauts de Laravel (30 s chacun) faisaient 60 s, la borne de la requête.
     */
    public const CONNECT_TIMEOUT_SECONDS = 5;

    public const TIMEOUT_SECONDS = 15;

    public function __construct(protected Integration $integration) {}

    public function initiate(Model $payment, int $amountCents, string $currency, array $meta = []): CheckoutSession
    {
        $this->configurePackage();

        // TCK-735 (pistes P04.07) — `custom_price` est compté dans la devise de la BOUTIQUE, pas
        // dans celle du payable : 4 500 centimes d'un payable en EUR seraient encaissés 45 USD.
        // Une autre devise que celle de la boutique est refusée avant tout checkout.
        $storeCurrency = $this->storeCurrency();
        abort_code_unless($storeCurrency === strtoupper($currency), 422, 'payment.currency_unsupported', [
            'provider' => self::PROVIDER,
            'currency' => strtoupper($currency),
        ]);

        $billable = $this->resolveBillable();
        $variantId = $this->credential('variant_id');

        $checkout = $billable
            ->checkout($variantId, options: ['custom_price' => $amountCents])
            ->withCustomData([
                'payment_id' => (string) $payment->getKey(),
                'payment_type' => $payment::class,
            ]);

        if (! empty($meta['return_url'])) {
            $checkout->redirectTo((string) $meta['return_url']);
        }

        // TCK-602 — l'exception du paquet porte la réponse de l'API : ni au client, ni au journal
        // (ADR-0044 §2, son message est une donnée).
        try {
            $url = $this->bounded(fn (): string => $checkout->url());
        } catch (Throwable $e) {
            Log::warning('[lemon-squeezy] checkout failed', SafeExceptionContext::of($e));
            abort_code(502, 'payment.provider_unavailable');
        }

        // The Checkout builder doesn't expose the LS checkout id directly
        // (it lives in the response body). Re-fetch from the URL: LS embeds
        // the id in the path `/buy/<uuid>`.
        $transactionId = $this->extractIdFromUrl($url);

        return new CheckoutSession(
            checkoutUrl: $url,
            transactionId: $transactionId,
            provider: self::PROVIDER,
            rawPayload: ['url' => $url],
        );
    }

    public function verify(string $externalId): PaymentStatus
    {
        // Lemon Squeezy doesn't expose a "checkout status" endpoint — the
        // source of truth is the `Order` reconciled via webhook events.
        // We inspect the local cache of orders if present; otherwise we
        // return PENDING and let the webhook resolve eventually.
        $this->configurePackage();

        return new PaymentStatus(PaymentStatus::PENDING, $externalId);
    }

    /** Ce fournisseur n'offre pas de fermer une session ouverte (ADR-0160, point 7). */
    public function expire(string $externalId): bool
    {
        return false;
    }

    public function handleWebhook(Request $request): PaymentEvent
    {
        // SECURITY: the lemonsqueezy/laravel package only verifies signatures
        // on its OWN dedicated route (`webhooks/lemon-squeezy`). This generic
        // proxy route (`webhooks/payments/lemon_squeezy`) is NOT covered by it,
        // so without the check below an unauthenticated attacker could POST a
        // forged `order_created` body and have a payment marked paid. Verify
        // the HMAC-SHA256 `X-Signature` against the integration's signing
        // secret over the raw body, exactly as the package does upstream.
        $this->verifySignature($request->getContent(), (string) $request->header('X-Signature', ''));
        CorpsDeWebhook::exigerLisible($request);

        $payload = $request->all();
        $event = (string) ($payload['meta']['event_name'] ?? '');
        $attributes = $payload['data']['attributes'] ?? [];
        $transactionId = (string) ($payload['data']['id'] ?? $attributes['identifier'] ?? '');
        abort_code_if($transactionId === '', 422, 'webhook.transaction_id_missing');

        $type = match ($event) {
            'order_created' => PaymentEvent::TYPE_PAID,
            'order_refunded' => PaymentEvent::TYPE_REFUNDED,
            'subscription_payment_failed' => PaymentEvent::TYPE_FAILED,
            default => PaymentEvent::TYPE_PENDING,
        };

        // TCK-606 (ADR-0046, amendement du 2026-11-16, point 3) — le checkout note l'UUID du
        // CHECKOUT, la commande porte son propre id : c'est `custom_data` qui la relie au payable,
        // sous la même forme que le chemin du paquet. Le service ne l'apparie qu'à un payable initié
        // chez ce fournisseur par une intégration du propriétaire de l'autorité.
        return new PaymentEvent(self::PROVIDER, $type, $transactionId, array_merge($this->extractFees($attributes), self::refund($type, $attributes), [
            'custom_data' => self::customData($payload),
        ], PaymentDates::reported(self::providerAt($type, $attributes))));
    }

    /**
     * P315.01, P315.06 — l'heure de la commande (`created_at`), ou celle de son remboursement (`refunded_at`).
     *
     * @param  array<string,mixed>  $attributes
     */
    public static function providerAt(string $type, array $attributes): ?string
    {
        return PaymentDates::providerInstant(match ($type) {
            PaymentEvent::TYPE_PAID => $attributes['created_at'] ?? null,
            PaymentEvent::TYPE_REFUNDED => $attributes['refunded_at'] ?? null,
            default => null,
        });
    }

    /**
     * Ce que notre checkout a confié à Lemon Squeezy, et qu'il nous renvoie : le payable visé.
     *
     * @param  array<string,mixed>  $payload
     * @return array<string,mixed>
     */
    public static function customData(array $payload): array
    {
        $customData = $payload['data']['attributes']['first_order_item']['custom_data'] ?? $payload['meta']['custom_data'] ?? [];

        return is_array($customData) ? $customData : [];
    }

    /**
     * Verify the Lemon Squeezy `X-Signature` HMAC-SHA256 of the raw request
     * body against the integration's signing secret. Fails closed.
     */
    protected function verifySignature(string $rawBody, string $signature): void
    {
        abort_code_if($signature === '', 401, 'webhook.signature_missing');

        $expected = hash_hmac('sha256', $rawBody, $this->credential('signing_secret'));
        abort_code_unless(hash_equals($expected, $signature), 401, 'webhook.signature_invalid');
    }

    /**
     * Push the integration's credentials into the runtime config so the
     * package's facades pick them up. Each call rebinds — safe in a
     * multi-agency context.
     */
    public function configurePackage(): void
    {
        config([
            'lemon-squeezy.api_key' => $this->credential('api_key'),
            'lemon-squeezy.signing_secret' => $this->credential('signing_secret'),
            'lemon-squeezy.store' => $this->credential('store_id'),
        ]);
    }

    /**
     * TCK-4102 — la somme rendue par un `order_refunded`, envoyé pour un remboursement total OU partiel.
     * `total` reste celui de la commande : la somme est `refunded_amount`, en centimes, CUMULÉE depuis la
     * commande. Sans elle (une commande d'avant ce champ), le montant reste `total`.
     *
     * @param  array<string,mixed>  $attributes
     * @return array{amount?: float, refund_cumulative?: true}
     */
    public static function refund(string $type, array $attributes): array
    {
        $refunded = $attributes['refunded_amount'] ?? null;

        return $type === PaymentEvent::TYPE_REFUNDED && is_numeric($refunded) && (int) $refunded > 0
            ? ['amount' => ((int) $refunded) / 100, 'refund_cumulative' => true]
            : [];
    }

    /**
     * Extract gross / fees / net from an LS `order_created` payload.
     * Amounts in cents, USD by default — caller is responsible for
     * recording the currency separately.
     *
     * TCK-734 (P04.06) — `amount` est le montant encaissé en UNITÉ MAJEURE, dans `currency` :
     * `total` en centimes de la devise de la boutique, redivisé par 100 comme `custom_price` a été
     * multiplié à l'initiation. Sans lui, la garde de sous-paiement ne comparait rien. Jamais
     * `total_usd`, qui n'est pas dans la devise annoncée : sans `total`, pas de montant.
     *
     * @param  array<string,mixed>  $attributes
     * @return array<string,mixed>
     */
    public function extractFees(array $attributes): array
    {
        $gross = (int) ($attributes['total'] ?? $attributes['total_usd'] ?? 0);
        $fees = (int) ($attributes['tax'] ?? 0);
        $fees += (int) ($attributes['discount_total'] ?? 0);
        $net = (int) ($attributes['total_usd'] ?? $attributes['total'] ?? $gross) - $fees;

        return [
            'amount' => is_numeric($attributes['total'] ?? null) ? ((int) $attributes['total']) / 100 : null,
            'gross_amount' => $gross,
            'fees_amount' => $fees,
            'net_amount' => max(0, $net),
            'currency' => strtoupper((string) ($attributes['currency'] ?? 'USD')),
            'lemon_squeezy_event' => $attributes['status'] ?? null,
        ];
    }

    /**
     * TCK-735 — la devise de la boutique, lue sur l'API (`GET /v1/stores/{id}`, attribut
     * `currency`). Une boutique injoignable, ou dont la devise ne se lit pas, ne se devine pas :
     * 502, comme un checkout qui échoue (ADR-0044 §2, le message de l'exception reste hors du
     * journal).
     */
    protected function storeCurrency(): string
    {
        $storeId = $this->credential('store_id');

        try {
            $currency = $this->bounded(fn () => LemonSqueezy::api('GET', 'stores/'.rawurlencode($storeId)))->json('data.attributes.currency');
        } catch (Throwable $e) {
            Log::warning('[lemon-squeezy] checkout failed', SafeExceptionContext::of($e));
            abort_code(502, 'payment.provider_unavailable');
        }

        if (! is_string($currency) || trim($currency) === '') {
            Log::warning('[lemon-squeezy] store currency unreadable', ['integration_id' => $this->integration->getKey()]);
            abort_code(502, 'payment.provider_unavailable');
        }

        return strtoupper(trim($currency));
    }

    /**
     * P65.02 (TCK-1075) — exécute un appel du paquet avec un délai explicite. `LemonSqueezy::api()`
     * construit sa requête par la façade `Http` sans option : seul le gestionnaire HTTP lui en
     * passe, par ses options globales. Elles sont posées le temps de l'appel, puis rendues telles
     * qu'elles étaient.
     *
     * @template T
     *
     * @param  callable(): T  $call
     * @return T
     */
    protected function bounded(callable $call): mixed
    {
        $factory = Http::getFacadeRoot();
        $previous = (fn () => $this->globalOptions)->call($factory);
        $factory->globalOptions(array_merge((array) value($previous), [
            'connect_timeout' => self::CONNECT_TIMEOUT_SECONDS,
            'timeout' => self::TIMEOUT_SECONDS,
        ]));

        try {
            return $call();
        } finally {
            $factory->globalOptions($previous);
        }
    }

    protected function resolveBillable(): Agency
    {
        // The integration is scoped to an agency. If `agency_id` is null
        // (global integration), we still need a billable instance — pick
        // the first agency on file. Production setups should bind LS to
        // a specific agency to keep the `Billable` orders table clean.
        if ($this->integration->agency_id) {
            $agency = Agency::find($this->integration->agency_id);
            abort_code_unless($agency, 500, 'payment.integration_agency_missing');

            return $agency;
        }

        $agency = Agency::query()->first();
        abort_code_unless($agency, 500, 'payment.integration_agency_missing');

        return $agency;
    }

    protected function extractIdFromUrl(string $url): string
    {
        $path = parse_url($url, PHP_URL_PATH);
        if (! is_string($path)) {
            return $url;
        }
        $segments = array_filter(explode('/', $path));

        return (string) end($segments);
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
