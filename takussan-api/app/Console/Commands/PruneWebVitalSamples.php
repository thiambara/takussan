<?php

namespace App\Console\Commands;

use App\Models\WebVitalSample;
use Illuminate\Console\Command;

/**
 * TCK-3025 (ADR-0141 § 6) — une mesure de Core Web Vitals se garde 90 jours (`config('web-vitals.retention_days')`),
 * au-delà de la plus longue fenêtre de la console (28 jours). Idempotente : une suppression par date, par lots.
 */
class PruneWebVitalSamples extends Command
{
    protected $signature = 'web-vitals:prune';

    protected $description = 'Supprime les mesures de Core Web Vitals de plus de 90 jours (TCK-3025, ADR-0141)';

    public function handle(): int
    {
        $limite = now()->subDays((int) config('web-vitals.retention_days', 90));
        $purged = 0;

        do {
            $ids = WebVitalSample::query()->where('created_at', '<', $limite)->orderBy('id')->limit(1000)->pluck('id');
            $purged += $ids->isEmpty() ? 0 : WebVitalSample::query()->whereIn('id', $ids)->delete();
        } while ($ids->count() === 1000);

        $this->info("{$purged} mesure(s) de Core Web Vitals supprimée(s).");

        return self::SUCCESS;
    }
}
