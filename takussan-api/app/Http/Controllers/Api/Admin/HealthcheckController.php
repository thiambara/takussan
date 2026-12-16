<?php

namespace App\Http\Controllers\Api\Admin;

use App\Exceptions\ApiError;
use App\Http\Controllers\Base\Controller;
use App\Services\Admin\HealthcheckService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

class HealthcheckController extends Controller
{
    /** TCK-3071 — une relance des sondes par opérateur toutes les 30 s. */
    public const REFRESH_DECAY_SECONDS = 30;

    public function __construct(private readonly HealthcheckService $service) {}

    public function __invoke(Request $request): JsonResponse
    {
        return $this->json(['data' => $this->rendu($request, $this->service->snapshot())]);
    }

    /**
     * TCK-3071 — relance les sondes (`HealthcheckService::refresh()`, qui remplace l'instantané en cache) et rend
     * l'instantané neuf. Super-admin seul (aucun geste déclaré : `EnsureSuperAdmin` refuse les autres niveaux). Ni
     * second facteur ni récapitulatif : le geste relit, il n'écrit rien d'autre que le cache.
     */
    public function refresh(Request $request): JsonResponse
    {
        $key = 'health-refresh:'.$request->user()->getKey();
        if (RateLimiter::tooManyAttempts($key, 1)) {
            $seconds = max(1, RateLimiter::availableIn($key));
            throw (new ApiError(429, 'health.refresh_throttled', ['seconds' => $seconds], ['Retry-After' => (string) $seconds]))
                ->with(['retry_after' => $seconds]);
        }
        RateLimiter::hit($key, self::REFRESH_DECAY_SECONDS);

        return $this->json(['data' => $this->rendu($request, $this->service->refresh())]);
    }

    /**
     * TCK-3071 — le message brut d'une sonde en échec (`error` : `SQLSTATE[08006] host db-internal:5432`…) nomme des
     * hôtes et des chemins internes : il n'est rendu qu'au super_admin. Pour `viewer` et `support`, la clé est
     * ABSENTE (le motif traduit `reason` reste). Le filtrage porte sur la copie rendue, jamais sur l'instantané en
     * cache, qui sert aussi l'accueil et les alertes.
     *
     * @param  array<string,mixed>  $snapshot
     * @return array<string,mixed>
     */
    private function rendu(Request $request, array $snapshot): array
    {
        if ($request->user()?->agitEnConsole() === true) {
            return $snapshot;
        }

        foreach ($snapshot as $name => $probe) {
            if (is_array($probe)) {
                unset($probe['error']);
                $snapshot[$name] = $probe;
            }
        }

        return $snapshot;
    }
}
