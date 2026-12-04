<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Models\WebVitalSample;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3025 (ADR-0141 § 6) — `GET /api/admin/web-vitals` : le 75ᵉ centile des Core Web Vitals des visiteurs du site
 * public, par gabarit × métrique × appareil, sur 7 et 28 jours. Geste `platform.reports.view` (tout niveau
 * d'opérateur), comme les autres rapports de la console.
 *
 * **Le centile est CONTINU** (`percentile_cont(0.75)`, interpolation linéaire entre les deux rangs voisins — la
 * définition par défaut de NumPy et des tableurs), en UNE requête : la fenêtre de 7 jours est un `FILTER` sur
 * celle de 28. Une ligne n'existe que pour un triplet mesuré dans les 28 jours ; sans mesure dans les 7 jours, ses
 * champs `_7d` valent `null` et `samples_7d` 0. La note d'un centile se juge sur les seuils de la bibliothèque
 * `web-vitals` ({@see WebVitalSample::ratingOf()}).
 */
final class AdminWebVitalController extends Controller
{
    public const WINDOWS = [7, 28];

    public function index(): JsonResponse
    {
        $maintenant = now();
        $depuis7 = $maintenant->copy()->subDays(7);
        $depuis28 = $maintenant->copy()->subDays(28);

        $lignes = DB::table('web_vital_samples')
            ->select(['template', 'metric', 'device'])
            ->selectRaw('percentile_cont(0.75) WITHIN GROUP (ORDER BY value) FILTER (WHERE created_at >= ?) AS p75_7d', [$depuis7])
            ->selectRaw('count(*) FILTER (WHERE created_at >= ?) AS samples_7d', [$depuis7])
            ->selectRaw('percentile_cont(0.75) WITHIN GROUP (ORDER BY value) AS p75_28d')
            ->selectRaw('count(*) AS samples_28d')
            ->where('created_at', '>=', $depuis28)
            ->groupBy(['template', 'metric', 'device'])
            ->orderBy('template')->orderBy('metric')->orderBy('device')
            ->get();

        $rows = $lignes->map(function (object $l): array {
            $p7 = $l->p75_7d === null ? null : round((float) $l->p75_7d, 4);
            $p28 = round((float) $l->p75_28d, 4);
            $connue = isset(WebVitalSample::THRESHOLDS[$l->metric]);

            return [
                'template' => $l->template,
                'metric' => $l->metric,
                'device' => $l->device,
                'p75_7d' => $p7,
                'rating_7d' => $p7 !== null && $connue ? WebVitalSample::ratingOf($l->metric, $p7) : null,
                'samples_7d' => (int) $l->samples_7d,
                'p75_28d' => $p28,
                'rating_28d' => $connue ? WebVitalSample::ratingOf($l->metric, $p28) : null,
                'samples_28d' => (int) $l->samples_28d,
            ];
        })->values()->all();

        return $this->json(['data' => [
            'windows' => self::WINDOWS,
            'rows' => $rows,
        ]]);
    }
}
