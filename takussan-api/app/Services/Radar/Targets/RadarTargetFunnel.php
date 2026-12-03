<?php

namespace App\Services\Radar\Targets;

use App\Models\Enums\RadarListingStage;
use App\Models\RadarTarget;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3064 — l'entonnoir d'une cible : ce qu'elle a fait entrer (`found`, les annonces liées), et combien en sont à la
 * relecture ou au-delà (`reviewed`), au démarchage ou au-delà (`contacted`), publiées (`published`). Les étapes se lisent
 * sur {@see RadarListingStage::reachedOrBeyond()}. Une requête pour toutes les cibles d'une page.
 */
final class RadarTargetFunnel
{
    /**
     * @param  list<int>  $targetIds
     * @return array<int, array{found: int, reviewed: int, contacted: int, published: int}>
     */
    public static function of(array $targetIds): array
    {
        if ($targetIds === []) {
            return [];
        }
        $in = fn (RadarListingStage $step): array => array_map(fn (RadarListingStage $s) => $s->value, RadarListingStage::reachedOrBeyond($step));
        $filter = fn (RadarListingStage $step): string => 'count(*) filter (where l.stage in ('.implode(', ', array_fill(0, count($in($step)), '?')).'))';

        $rows = DB::table('radar_listing_target as t')
            ->join('radar_listings as l', 'l.id', '=', 't.radar_listing_id')
            ->whereIn('t.radar_target_id', $targetIds)
            ->groupBy('t.radar_target_id')
            ->select('t.radar_target_id')
            ->selectRaw('count(*) as found')
            ->selectRaw($filter(RadarListingStage::Reviewed).' as reviewed', $in(RadarListingStage::Reviewed))
            ->selectRaw($filter(RadarListingStage::Contacted).' as contacted', $in(RadarListingStage::Contacted))
            ->selectRaw($filter(RadarListingStage::Published).' as published', $in(RadarListingStage::Published))
            ->get()
            ->keyBy('radar_target_id');

        $out = [];
        foreach ($targetIds as $id) {
            $row = $rows->get($id);
            $out[$id] = [
                'found' => (int) ($row->found ?? 0),
                'reviewed' => (int) ($row->reviewed ?? 0),
                'contacted' => (int) ($row->contacted ?? 0),
                'published' => (int) ($row->published ?? 0),
            ];
        }

        return $out;
    }

    /** `include=funnel` est demandé (liste comme fiche). */
    public static function requested(Request $request): bool
    {
        $raw = ParametreUnique::chaine($request, 'include');

        return $raw !== null && in_array('funnel', array_map('trim', explode(',', $raw)), true);
    }

    /**
     * Pose l'entonnoir sur chaque cible (`funnel`, rendu par `RadarTargetResource`).
     *
     * @param  Collection<int, RadarTarget>  $targets
     */
    public static function attach(Collection $targets): void
    {
        $funnels = self::of($targets->pluck('id')->filter()->map(fn ($id) => (int) $id)->values()->all());
        foreach ($targets as $target) {
            if ($target->id !== null) {
                $target->setAttribute('funnel', $funnels[(int) $target->id]);
            }
        }
    }
}
