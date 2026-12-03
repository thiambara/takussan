<?php

namespace App\Console\Commands;

use App\Http\Resources\Bases\BaseResource;
use App\Models\AlertTrigger;
use App\Services\Admin\HealthcheckService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Les alertes d'EXPLOITATION (TCK-600, S16). Une alerte ne naissait que d'une activité métier
 * (`Activity::created` → `DispatchAlerts`) : une rafale d'échecs de jobs, une file à l'arrêt ou une
 * santé dégradée ne prévenaient personne.
 *
 * Chaque condition est écrite en activité (`ops_*`, alertable) à sa TRANSITION seulement — de
 * « non » à « oui ». Tant qu'elle dure, les passages suivants se taisent ; qu'elle cesse, et la
 * prochaine apparition alerte de nouveau. Sans cet état, une file arrêtée enverrait une alerte
 * toutes les cinq minutes jusqu'à ce qu'on coupe la règle.
 */
class EvaluateOperationalAlerts extends Command
{
    protected $signature = 'alerts:evaluate';

    protected $description = "Écrit les alertes d'exploitation (échecs de jobs, files, santé) à leur transition";

    /** Échecs de jobs sur l'heure glissante qui font une rafale. */
    public const FAILED_JOBS_SPIKE_THRESHOLD = 20;

    public function handle(HealthcheckService $health): int
    {
        $snapshot = $health->snapshot();

        $failed = DB::table('failed_jobs')->where('failed_at', '>=', now()->subHour())->count();
        $this->transition('ops_failed_jobs_spike', $failed >= self::FAILED_JOBS_SPIKE_THRESHOLD, [
            'failed_jobs_1h' => $failed,
            'threshold' => self::FAILED_JOBS_SPIKE_THRESHOLD,
        ]);

        $queue = $snapshot['queue'] ?? [];
        $workers = $snapshot['workers'] ?? [];
        $this->transition('ops_queue_stalled', ($queue['status'] ?? 'ok') !== 'ok' || ($workers['status'] ?? 'ok') === 'failed', [
            'queue_status' => $queue['status'] ?? null,
            'oldest_pending_seconds' => $queue['oldest_pending_seconds'] ?? null,
            'workers_status' => $workers['status'] ?? null,
        ]);

        $failing = collect($snapshot)
            ->filter(fn ($probe) => is_array($probe) && ($probe['status'] ?? 'ok') !== 'ok')
            ->map(fn (array $probe) => $probe['status'])
            ->sortKeys()
            ->all();
        // TCK-769 (P14.05) — la santé ré-alerte quand l'ENSEMBLE des sondes en échec ou leur
        // niveau change, pas seulement au passage de « ok » à « pas ok » : un `degraded` permanent
        // (courriel en `log` en préproduction) taisait ensuite tout `failed`.
        $this->transition('ops_health_degraded', ($snapshot['status'] ?? 'ok') !== 'ok', [
            'status' => $snapshot['status'] ?? null,
            'failing' => $failing,
        ], json_encode([$snapshot['status'] ?? null, $failing]));

        return self::SUCCESS;
    }

    public static function stateKey(string $event): string
    {
        return "alerts:ops-state:{$event}";
    }

    /**
     * TCK-3038 — l'instant d'ENTRÉE dans l'état (« SMS dégradé depuis 13:50 » de l'accueil de la console). Posé au
     * premier passage actif seulement (`add` : un changement de signature pendant l'état, TCK-769, ne le remet pas à
     * zéro), effacé à la sortie. Il date l'état d'ensemble, pas une sonde.
     */
    public static function sinceKey(string $event): string
    {
        return "alerts:ops-since:{$event}";
    }

    /**
     * `$signature` décrit l'état actif : tant qu'il ne change pas, la condition qui dure se tait ;
     * qu'il change, et elle alerte de nouveau. Sans signature, seul le passage à « oui » alerte.
     *
     * @param  array<string,mixed>  $properties
     */
    private function transition(string $event, bool $active, array $properties, ?string $signature = null): void
    {
        $was = Cache::get(self::stateKey($event), false);
        $now = $active ? ($signature ?? true) : false;
        Cache::forever(self::stateKey($event), $now);
        // TCK-3038 — l'instant d'entrée dans l'état, gardé tant qu'il dure.
        if ($active) {
            Cache::add(self::sinceKey($event), BaseResource::instantOnWire(now()));
        } else {
            Cache::forget(self::sinceKey($event));
        }

        if ($active && $was !== $now) {
            activity('Ops')->event($event)->withProperties($properties)->log($event);
            $this->line($event);
        }

        // TCK-3034 (ADR-0142 § 7) — la SORTIE de l'état : son déclenchement ouvert se résout seul. Sans regarder
        // l'état gardé en cache, qui peut avoir été vidé entre deux passages ; un passage sans rien d'ouvert
        // n'écrit rien. Un changement de signature pendant l'état clôt l'ancien en `superseded` à l'ouverture
        // du nouveau (`AlertRuleService::journal()`).
        if (! $active) {
            AlertTrigger::query()
                ->where('event', $event)
                ->whereNull('resolved_at')
                ->update(['resolved_at' => now(), 'resolution' => AlertTrigger::RESOLUTION_AUTO, 'updated_at' => now()]);
        }
    }
}
