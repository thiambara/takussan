<?php

use App\Http\Middleware\RefuseUnreadableLemonSqueezyBody;
use App\Http\Middleware\RequireLemonSqueezySigningSecret;
use Illuminate\Support\Facades\Route;
use LemonSqueezy\Laravel\Http\Controllers\WebhookController;
use LemonSqueezy\Laravel\Http\Middleware\VerifyWebhookSignature;

/**
 * TCK-602 (ADR-0051 §4) — la route du paquet `lemonsqueezy/laravel`, reprise à l'URL et au nom
 * IDENTIQUES (`/{lemon-squeezy.path}/webhook`, `lemon-squeezy.webhook`, hors préfixe `/api`) : le
 * tableau de bord Lemon Squeezy n'a rien à changer. Le paquet la montait sans débit ni trace
 * (`LemonSqueezy::ignoreRoutes()`, dans `AppServiceProvider::register()`) ; elle passe désormais par
 * `throttle:60,1` puis le journal des webhooks, AVANT le middleware de signature du contrôleur du
 * paquet — un `X-Signature` faux laisse donc sa ligne `rejected`.
 *
 * `authenticated_at` est posé par `App\Listeners\Payments\MarkLemonSqueezyWebhookAuthenticated`,
 * à l'événement `WebhookReceived` que le paquet n'émet qu'après la signature.
 *
 * P98.08 (TCK-1172) — sans `lemon-squeezy.signing_secret`, le paquet ne vérifie rien : la route
 * refuse alors tout, après le journal (`RequireLemonSqueezySigningSecret`).
 *
 * TCK-3649 (P301.02) — la signature du paquet est nommée ici aussi (Laravel ne la joue qu'une fois) : un corps signé
 * et illisible se refuse juste après elle (`RefuseUnreadableLemonSqueezyBody`).
 */
Route::prefix((string) config('lemon-squeezy.path'))
    ->as('lemon-squeezy.')
    ->middleware(['throttle:60,1,lemon-squeezy-webhook', 'webhook.journal:payment,lemon_squeezy', RequireLemonSqueezySigningSecret::class, VerifyWebhookSignature::class, RefuseUnreadableLemonSqueezyBody::class])
    ->group(function (): void {
        Route::post('webhook', WebhookController::class)->name('webhook');
    });
