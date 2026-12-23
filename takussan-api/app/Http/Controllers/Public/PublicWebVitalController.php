<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Public\StoreWebVitalRequest;
use App\Models\WebVitalSample;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3025 (ADR-0141 § 6) — `POST /api/public/web-vitals` : le navigateur d'un visiteur du site public déclare une
 * mesure de Core Web Vitals (balise `sendBeacon`, corps de formulaire). 204 sans corps.
 *
 * - **Aucun identifiant** : seul `validated()` est écrit — listes fermées, une valeur bornée. Ni l'adresse, ni
 *   l'agent utilisateur, ni le `Referer`, ni le compte ne sont lus ici ; le limiteur se clé par visiteur, en cache,
 *   jamais dans la table.
 * - **Échantillonnée** si le volume l'exige : `config('web-vitals.sample_rate')` (1 = tout garder).
 */
final class PublicWebVitalController extends Controller
{
    public function store(StoreWebVitalRequest $request): JsonResponse
    {
        $taux = (float) config('web-vitals.sample_rate', 1.0);

        if ($taux >= 1.0 || ($taux > 0.0 && mt_rand() / mt_getrandmax() < $taux)) {
            WebVitalSample::query()->create($request->validated());
        }

        return $this->json(null, 204);
    }
}
