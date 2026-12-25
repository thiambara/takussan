<?php

namespace App\Jobs\Lease;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Services\Lease\ProlongationDeLEcheancier;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * TCK-3627 (P299.03) — tâche quotidienne : tout bail en cours sans date de fin garde douze mois de loyers à venir. La
 * règle est dans {@see ProlongationDeLEcheancier}. Idempotente : la suite part du dernier mois déjà couvert, relu sous le
 * verrou du bail. Un bail qui lève est rapporté et n'arrête pas les suivants ; la tâche finit en échec.
 */
class ExtendOpenEndedSchedulesJob implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(ProlongationDeLEcheancier $prolongation): int
    {
        $ecrits = 0;
        $echecs = new EchecsIsoles;

        $prolongation->candidats()->select('id')->chunkById(100, function ($baux) use ($prolongation, $echecs, &$ecrits): void {
            foreach ($baux as $bail) {
                $echecs->isoler(['lease_id' => $bail->id], function () use ($prolongation, $bail, &$ecrits): void {
                    $ecrits += $prolongation->prolonger($bail->id);
                });
            }
        });
        $echecs->relancerLePremier();

        return $ecrits;
    }
}
