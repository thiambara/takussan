<?php

namespace App\Jobs;

use App\Models\Activity;
use App\Models\Lease;
use App\Services\Lease\AvisDEcheancierTardif;
use App\Services\Model\LeaseService;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

class GenerateLeasePaymentSchedule implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public readonly Lease $lease) {}

    public function handle(LeaseService $leaseService, AvisDEcheancierTardif $avis): void
    {
        // Lu avant d'écrire : la trace d'un échec passé, pas de celui-ci.
        $rattrapage = $this->rattrapeUnEchec();

        // VERIF-596 — « aucune échéance » se juge sous le verrou du bail, dans le service : un
        // contrôle ici, hors verrou, laissait une génération manuelle concurrente doubler l'échéancier.
        $ecrites = $leaseService->generateScheduleIfMissing($this->lease);

        // TCK-3535 (P297.06) — entre l'échec et ce passage, l'écran du locataire a promis un avis.
        if ($rattrapage) {
            $avis->envoyer($this->lease, $ecrites);
        }
    }

    /**
     * TCK-3535 — l'échec définitif, écrit SUR LE BAIL : `queue:retry` remet les tentatives à zéro, et la
     * tâche relancée ne saurait plus qu'elle rattrape. Même activité alertable que les autres tâches de
     * bail (`AlertsOnFirstFailure`), sans le message de l'exception (ADR-0044 § 2).
     */
    public function failed(?Throwable $e): void
    {
        $contexte = $e !== null ? SafeExceptionContext::of($e) : [];

        activity('Ops')
            ->event('ops_critical_job_failed')
            ->performedOn($this->lease)
            ->withProperties([
                'job' => class_basename(static::class),
                'exception' => $contexte['exception'] ?? null,
                'at' => $contexte['at'] ?? null,
            ])
            ->log('ops_critical_job_failed');
    }

    private function rattrapeUnEchec(): bool
    {
        return $this->attempts() > 1 || Activity::query()
            ->forSubject($this->lease)
            ->where('event', 'ops_critical_job_failed')
            ->where('properties->job', class_basename(static::class))
            ->exists();
    }
}
