<?php

namespace App\Services\Radar\Crawl;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\RadarCrawlStatus;
use App\Models\Enums\RadarListingStage;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3064 — ce que la collecte rapporte : les passages d'une période et leurs comptes sommés, au total et par site, et
 * combien des annonces neuves qu'ils ont trouvées sont publiées. **La période se juge sur `created_at` du passage** (sa mise
 * en file) : un passage en file n'a pas encore de `started_at`, et il compte déjà comme un passage de la période.
 *
 * `new_last_7_days` de l'onglet Collecte lit la même somme ({@see self::newSince()}) : la synthèse à 7 jours et la ligne du
 * site ne peuvent pas diverger.
 */
final class RadarCrawlYield
{
    private function runs(CarbonInterface $since): Builder
    {
        return DB::table('radar_crawl_runs as r')->where('r.created_at', '>=', $since);
    }

    /**
     * @param  list<string>  $sites  les sites configurés : chacun a sa ligne, zéro compris
     * @return array<string, mixed>
     */
    public function summary(int $days, array $sites): array
    {
        $since = Carbon::now()->subDays($days);
        $published = DB::table('radar_listings as l')
            ->selectRaw('l.discovered_by_run_id, count(*) as published')
            ->where('l.stage', RadarListingStage::Published->value)
            ->whereNotNull('l.discovered_by_run_id')
            ->groupBy('l.discovered_by_run_id');

        $rows = $this->runs($since)
            ->leftJoinSub($published, 'pub', 'pub.discovered_by_run_id', '=', 'r.id')
            ->groupBy('r.site')
            ->select('r.site')
            ->selectRaw('count(*) as runs')
            ->selectRaw('count(*) filter (where r.status = ?) as runs_failed', [RadarCrawlStatus::Failed->value])
            ->selectRaw('coalesce(sum(r.pages_read), 0) as pages')
            ->selectRaw('coalesce(sum(r.cards_seen), 0) as cards')
            ->selectRaw('coalesce(sum(r.listings_created), 0) as new')
            ->selectRaw('coalesce(sum(r.listings_known), 0) as known')
            ->selectRaw('coalesce(sum(r.cards_skipped), 0) as out_of_scope')
            ->selectRaw('coalesce(sum(pub.published), 0) as published_from_new')
            ->get()
            ->keyBy('site');

        $keys = ['runs', 'runs_failed', 'pages', 'cards', 'new', 'known', 'out_of_scope', 'published_from_new'];
        $total = array_fill_keys($keys, 0);
        $bySite = [];
        foreach (array_values(array_unique([...$sites, ...$rows->keys()->map(fn ($s) => (string) $s)->all()])) as $site) {
            $row = $rows->get($site);
            $line = ['site' => $site];
            foreach ($keys as $key) {
                $line[$key] = (int) ($row->{$key} ?? 0);
                $total[$key] += $line[$key];
            }
            $bySite[] = $line;
        }

        return ['days' => $days, 'since' => BaseResource::instantOnWire($since)] + $total + ['sites' => $bySite];
    }

    /**
     * Les annonces neuves trouvées par les passages de chaque site depuis `$since`.
     *
     * @return array<string, int>
     */
    public function newSince(CarbonInterface $since): array
    {
        return $this->runs($since)
            ->groupBy('r.site')
            ->selectRaw('r.site, coalesce(sum(r.listings_created), 0) as new')
            ->pluck('new', 'site')
            ->map(fn ($n) => (int) $n)
            ->all();
    }

    /**
     * Le dernier passage de chaque site (le plus récemment mis en file).
     *
     * @return array<string, array{id: int, started_at: string|null, status: string, stop_reason: string|null}>
     */
    public function lastRuns(): array
    {
        return DB::table('radar_crawl_runs')
            ->selectRaw('distinct on (site) site, id, started_at, status, stop_reason')
            ->orderBy('site')->orderByDesc('created_at')->orderByDesc('id')
            ->get()
            ->mapWithKeys(fn ($r) => [(string) $r->site => [
                'id' => (int) $r->id,
                'started_at' => $r->started_at === null ? null : BaseResource::instantOnWire(Carbon::parse($r->started_at)),
                'status' => (string) $r->status,
                'stop_reason' => $r->stop_reason,
            ]])
            ->all();
    }
}
