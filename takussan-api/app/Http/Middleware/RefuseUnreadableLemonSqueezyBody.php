<?php

namespace App\Http\Middleware;

use App\Listeners\Payments\MarkLemonSqueezyWebhookAuthenticated;
use App\Services\Webhooks\CorpsDeWebhook;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * TCK-3649 (P301.02) — la route du paquet Lemon Squeezy : son contrôleur rend 200 dès qu'il ne trouve pas de nom
 * d'événement, AVANT l'événement `WebhookReceived` par lequel la ligne du journal est authentifiée. Un corps illisible
 * se refuse donc ici, juste après la signature.
 */
class RefuseUnreadableLemonSqueezyBody
{
    public function __construct(private readonly MarkLemonSqueezyWebhookAuthenticated $authentification) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (CorpsDeWebhook::estIllisible($request)) {
            $this->authentification->authentifier();
            CorpsDeWebhook::exigerLisible($request);
        }

        return $next($request);
    }
}
