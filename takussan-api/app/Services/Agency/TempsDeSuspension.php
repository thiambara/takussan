<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Services\Admin\TempsDeMaintenance;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Spatie\Activitylog\Models\Activity;

/**
 * TCK-3607, TCK-3611 (ADR-0048, amendement du 2026-12-25) — l'agence est-elle suspendue, et ce que sa suspension doit aux
 * personnes à qui elle a refusé un geste. LE seul endroit où ce temps se calcule, pendant de {@see TempsDeMaintenance} :
 *  · {@see self::estSuspendue()} : pour ce qui n'est pas une requête jugée par `EnsureAgencyWritable` ;
 *  · {@see self::echeanceRendue()} : un délai qui courait est repoussé de la durée réelle de la suspension.
 *
 * Aucune colonne ne date une suspension : ses bornes se lisent dans le journal d'activité, qu'écrivent
 * `AgencyModerationController::suspend` et `reinstate`.
 */
class TempsDeSuspension
{
    private const DEBUT = 'super_admin_agency_suspended';

    private const FIN = 'super_admin_agency_reinstated';

    public function estSuspendue(?int $agence): bool
    {
        return $agence !== null
            && Agency::query()->whereKey($agence)->where('status', AgencyStatus::Suspended)->exists();
    }

    /**
     * L'échéance d'un délai qui court depuis `$depart`, repoussée de la durée entière de chaque suspension LEVÉE qui l'a
     * interrompu. Une suspension en cours n'a pas de durée : l'appelant juge d'abord {@see self::estSuspendue()}.
     */
    public function echeanceRendue(?int $agence, CarbonInterface $depart, CarbonInterface $echeance): CarbonImmutable
    {
        $echeance = CarbonImmutable::instance($echeance);
        if ($agence === null) {
            return $echeance;
        }

        foreach ($this->levees($agence) as [$debut, $fin]) {
            if ($fin > $depart && $debut <= $echeance) {
                $echeance = $echeance->addSeconds((int) $debut->diffInSeconds($fin, true));
            }
        }

        return $echeance;
    }

    /** Les agences dont une suspension a été levée, pour une présélection en SQL : {@see self::echeanceRendue()} juge. */
    public function agencesLevees(): Builder
    {
        return Activity::query()
            ->where('subject_type', (new Agency)->getMorphClass())
            ->where('event', self::FIN)
            ->select('subject_id');
    }

    /**
     * Les suspensions levées, dans l'ordre. Suspendre une agence déjà suspendue n'en ouvre pas une seconde.
     *
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    private function levees(int $agence): array
    {
        $levees = [];
        $debut = null;
        $bornes = Activity::query()
            ->where('subject_type', (new Agency)->getMorphClass())
            ->where('subject_id', $agence)
            ->whereIn('event', [self::DEBUT, self::FIN])
            ->orderBy('created_at')->orderBy('id')
            ->get(['event', 'created_at']);

        foreach ($bornes as $borne) {
            $instant = CarbonImmutable::instance($borne->created_at);
            if ($borne->event === self::DEBUT) {
                $debut ??= $instant;
            } elseif ($debut !== null) {
                $levees[] = [$debut, $instant];
                $debut = null;
            }
        }

        return $levees;
    }
}
