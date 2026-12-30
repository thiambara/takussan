<?php

namespace App\Http\Middleware;

use App\Services\Admin\MaintenanceService;
use App\Services\Webhooks\WebhookJournal;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Refuse en 503 ce que la fenêtre de maintenance ferme ({@see MaintenanceService::shouldBlock()}).
 *
 * TCK-3320 (P276.05) — un webhook journalisé n'est pas refusé ici mais par son journal, une fois authentifié
 * ({@see WebhookJournal::authenticated()}) : refusé plus tôt, l'appel ne laissait aucune ligne, donc rien à rejouer.
 */
class MaintenanceMode
{
    public function __construct(private readonly MaintenanceService $maintenance) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($this->maintenance->shouldBlock($request->method(), $request->path())) {
            if (! $this->isJournalized($request)) {
                throw $this->maintenance->refusal();
            }
            $request->attributes->set(WebhookJournal::REFUSED_FOR_MAINTENANCE, true);
        }

        return $next($request);
    }

    private function isJournalized(Request $request): bool
    {
        foreach ($request->route()?->gatherMiddleware() ?? [] as $middleware) {
            if (is_string($middleware) && str_starts_with($middleware, 'webhook.journal')) {
                return true;
            }
        }

        return false;
    }
}
