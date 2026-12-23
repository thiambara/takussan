<?php

use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\PaymentGatewayController;
use App\Http\Controllers\Api\Webhooks\PaymentWebhookController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    // TCK-940 (P46.01) — plus de `POST payments` : un paiement se crée par les voies imbriquées
    // (`leases/{id}/payments`, `bookings/{id}/payments`) et se règle par `mark-paid`.

    // Consolidated history across BookingPayment + LeasePayment with
    // entity_type / entity_id / status / date filters.
    Route::get('payments/history', [PaymentController::class, 'history'])->name('payments.history');

    // TCK-079 — payment gateway. Polymorphic on the underlying payment
    // table (`booking-payments` | `lease-payments` | `invoices`) so the
    // service can resolve the right model + agency scope.
    Route::post('{paymentType}/{paymentId}/initiate', [PaymentGatewayController::class, 'initiate'])
        ->where(['paymentType' => 'booking-payments|lease-payments|invoices', 'paymentId' => '[0-9]{1,18}'])
        ->name('payments.gateway.initiate');

    // TCK-3180 (P264.01, P264.05) — en `POST` : la vérification interroge le fournisseur et peut solder la ligne.
    // En `GET`, elle passait la lecture seule d'une impersonation (ADR-0055 § 3).
    Route::post('{paymentType}/{paymentId}/verify', [PaymentGatewayController::class, 'verify'])
        ->middleware('throttle:payment-verify')
        ->where(['paymentType' => 'booking-payments|lease-payments|invoices', 'paymentId' => '[0-9]{1,18}'])
        ->name('payments.gateway.verify');

    // TCK-602 (ADR-0051 §3) — les fournisseurs proposés au payeur, sous l'autorisation de
    // l'initiation : le front ne lit plus `GET /api/integrations`, qui refuse le locataire.
    Route::get('{paymentType}/{paymentId}/providers', [PaymentGatewayController::class, 'providers'])
        ->where(['paymentType' => 'booking-payments|lease-payments|invoices', 'paymentId' => '[0-9]{1,18}'])
        ->name('payments.gateway.providers');
});

// TCK-079 — public webhook receiver. Throttled per integration (TCK-606: 60/min per token
// fingerprint, plus 600/min per IP) to mitigate replay floods. Signature verification is performed inside
// each driver's `handleWebhook()` (Wave / OM / LS via HMAC-SHA256).
//
// TCK-293 (ADR-0046) — une URL par intégration : `{token}` désigne l'intégration dont le secret
// vérifie la signature, et dont l'agence borne le rapprochement. Aucune contrainte de forme sur
// `{token}` : un jeton mal formé doit rendre le même 404 qu'un jeton inconnu, pas le 404 du routeur.
//
// TCK-602 (ADR-0051 §4) — le journal s'ouvre après le débit et AVANT la résolution du jeton et la
// signature : un rejet laisse sa ligne. Le jeton n'y est jamais écrit, l'intégration qu'il résout oui.
//
// TCK-606 — limiteurs NOMMÉS (`AppServiceProvider::bootRateLimiters`) : un seau par intégration
// (empreinte du jeton) plus une borne par IP ; la route 410 a le sien.
Route::post('webhooks/payments/{provider}/{token}', PaymentWebhookController::class)
    ->middleware(['throttle:payment-webhook', 'webhook.journal:payment'])
    ->name('payments.webhook');

// TCK-293 (ADR-0046 §8) — l'ancienne URL sans jeton rend 410, sans rien lire ni muter.
Route::post('webhooks/payments/{provider}', [PaymentWebhookController::class, 'gone'])
    ->middleware('throttle:payment-webhook-gone')
    ->name('payments.webhook.gone');
