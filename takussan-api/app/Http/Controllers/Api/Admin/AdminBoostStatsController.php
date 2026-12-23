<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\BoostStatsRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * TCK-633 lot F (ADR-0061 §10) — impressions, clics et taux de clic des emplacements, par jour.
 * TCK-3048 — une ligne par jour de la plage (zéros compris), et les crédits des annonces dans `totals`.
 * TCK-2525 (amendement du 2026-11-16) — et la place « Mise en avant » des agences sur la période :
 * places achetées et offertes (par date de création), crédits dépensés et remboursés pour elles.
 */
class AdminBoostStatsController extends Controller
{
    public function index(BoostStatsRequest $request): JsonResponse
    {
        // TCK-3048 — UNE ligne par jour de la plage, zéros compris : la série se génère en SQL (`generate_series`), et
        // les statistiques s'y joignent ; un jour sans impression reste une ligne à zéro, il ne disparaît plus.
        $rows = collect(DB::select(<<<'SQL'
            SELECT jours.jour::date AS date,
                   COALESCE(SUM(s.impressions), 0) AS impressions,
                   COALESCE(SUM(s.clicks), 0) AS clicks
            FROM generate_series(?::date, ?::date, interval '1 day') AS jours(jour)
            LEFT JOIN property_boost_daily_stats s ON s.date = jours.jour::date
            GROUP BY jours.jour
            ORDER BY jours.jour
            SQL, [$request->input('from'), $request->input('to')]))
            ->map(fn ($r) => [
                'date' => substr((string) $r->date, 0, 10),
                'impressions' => (int) $r->impressions,
                'clicks' => (int) $r->clicks,
                'ctr' => (int) $r->impressions > 0 ? round((int) $r->clicks / (int) $r->impressions, 4) : 0.0,
            ])
            ->values();

        $impressions = (int) $rows->sum('impressions');
        $clicks = (int) $rows->sum('clicks');

        $du = $request->input('from');
        $au = $request->input('to');
        $places = DB::table('agency_spotlights')
            ->whereRaw('created_at::date BETWEEN ?::date AND ?::date', [$du, $au])
            ->selectRaw("COUNT(*) FILTER (WHERE origin = 'purchased') AS purchased, COUNT(*) FILTER (WHERE origin = 'offered') AS offered")
            ->first();
        $credits = DB::table('credit_movements')
            ->whereNotNull('agency_spotlight_id')
            ->whereRaw('created_at::date BETWEEN ?::date AND ?::date', [$du, $au])
            ->selectRaw("COALESCE(-SUM(amount) FILTER (WHERE type = 'spend'), 0) AS spent, COALESCE(SUM(amount) FILTER (WHERE type = 'refund'), 0) AS refunded")
            ->first();

        // TCK-3048 — les crédits des mises en avant d'ANNONCES sur la période (à côté des places, inchangées).
        $annonces = DB::table('credit_movements')
            ->whereNotNull('property_boost_id')
            ->whereRaw('created_at::date BETWEEN ?::date AND ?::date', [$du, $au])
            ->selectRaw("COALESCE(-SUM(amount) FILTER (WHERE type = 'spend'), 0) AS spent, COALESCE(SUM(amount) FILTER (WHERE type = 'refund'), 0) AS refunded")
            ->first();

        return $this->json([
            'data' => $rows->all(),
            'spotlights' => [
                'purchased' => (int) ($places->purchased ?? 0),
                'offered' => (int) ($places->offered ?? 0),
                'credits_spent' => (int) ($credits->spent ?? 0),
                'credits_refunded' => (int) ($credits->refunded ?? 0),
            ],
            'totals' => [
                'impressions' => $impressions,
                'clicks' => $clicks,
                'ctr' => $impressions > 0 ? round($clicks / $impressions, 4) : 0.0,
                'credits_spent' => (int) ($annonces->spent ?? 0),
                'credits_refunded' => (int) ($annonces->refunded ?? 0),
            ],
        ]);
    }
}
