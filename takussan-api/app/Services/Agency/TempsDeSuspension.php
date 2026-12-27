<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\AgencySuspension;
use App\Models\Enums\AgencyStatus;
use App\Services\Admin\TempsDeMaintenance;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3607, TCK-3611 (ADR-0048, amendement du 2026-12-25) — l'agence est-elle suspendue, et ce que sa suspension doit aux
 * personnes à qui elle a refusé un geste. LE seul endroit où ce temps se calcule, pendant de {@see TempsDeMaintenance} :
 *  · {@see self::estSuspendue()} : pour ce qui n'est pas une requête jugée par `EnsureAgencyWritable` ;
 *  · {@see self::echeanceRendue()} : un délai qui courait est repoussé de la durée réelle de la suspension.
 *
 * TCK-4093 (P393.03, ADR-0175) — ses bornes se lisent dans `agency_suspensions`, qu'écrit `AgencyObserver`. Elles se lisaient
 * dans le journal d'activité : purgées à 12 mois, elles rendaient au locataire la pénalité dont la suspension l'avait dispensé.
 */
class TempsDeSuspension
{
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
        return AgencySuspension::query()->whereNotNull('ended_at')->select('agency_id');
    }

    /**
     * Les suspensions levées, dans l'ordre.
     *
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    private function levees(int $agence): array
    {
        return AgencySuspension::query()
            ->where('agency_id', $agence)
            ->whereNotNull('ended_at')
            ->orderBy('started_at')->orderBy('id')
            ->get(['started_at', 'ended_at'])
            ->map(fn (AgencySuspension $s): array => [CarbonImmutable::instance($s->started_at), CarbonImmutable::instance($s->ended_at)])
            ->values()->all();
    }

    /** L'agence entre dans `suspended`. Déjà suspendue, elle n'en ouvre pas une seconde. */
    public function ouvrir(Agency $agence): void
    {
        AgencySuspension::query()->firstOrCreate(['agency_id' => $agence->id, 'ended_at' => null], ['started_at' => now()]);
    }

    /** L'agence sort de `suspended`, par une levée ou par sa fermeture. */
    public function fermer(Agency $agence): void
    {
        AgencySuspension::query()->where('agency_id', $agence->id)->whereNull('ended_at')->update(['ended_at' => now()]);
    }

    public function enCours(Agency $agence): ?AgencySuspension
    {
        return AgencySuspension::query()->where('agency_id', $agence->id)->whereNull('ended_at')->first();
    }
}
