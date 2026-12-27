<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3726 (ADR-0048, amendement du 2026-12-25, « l'agence qui ferme avec un compte ») — l'agence a-t-elle encore du
 * personnel ACTIF : un profil d'administrateur ou d'agent, au statut `active`. Un bailleur n'en est pas. LA règle que
 * lisent l'effacement d'un compte et les effets d'une agence restée sans personne.
 */
final class PresenceDansLAgence
{
    /** Du personnel actif, `$sauf` ce compte s'il est donné. */
    public static function reste(int $agence, ?int $sauf = null): bool
    {
        foreach ([AgencyAdminProfile::class, AgentProfile::class] as $classe) {
            $profils = $classe::query()->where('agency_id', $agence)->active();
            if ($profils->when($sauf !== null, fn ($q) => $q->where('user_id', '!=', $sauf))->exists()) {
                return true;
            }
        }

        return false;
    }

    /**
     * TCK-3730 — l'agence est `inactive` et plus personne n'y est : elle suit la suspension pour la pénalité de loyer, la
     * panne urgente et les invitations (même amendement, point 4). `inactive` avec du personnel, elle ne change pas.
     */
    public static function fermeeSansPersonnel(?int $agence): bool
    {
        return $agence !== null && self::fermeesSansPersonnel(Agency::query()->whereKey($agence))->exists();
    }

    /**
     * TCK-3736 — la même règle sur une requête d'agences, pour un balayage.
     *
     * @param  Builder<Agency>  $agences
     * @return Builder<Agency>
     */
    public static function fermeesSansPersonnel(Builder $agences): Builder
    {
        $agences->where('agencies.status', AgencyStatus::Inactive);
        foreach ([AgencyAdminProfile::class, AgentProfile::class] as $classe) {
            $agences->whereNotExists($classe::query()->whereColumn((new $classe)->qualifyColumn('agency_id'), 'agencies.id')->active());
        }

        return $agences;
    }

    /**
     * TCK-3732 — la même, sans bailleur actif non plus : personne n'accueillera un séjour ni n'assurera une visite. Un
     * bailleur actif, lui, tient encore ses dossiers.
     */
    public static function fermeeSansPersonne(?Agency $agence): bool
    {
        return $agence?->status === AgencyStatus::Inactive
            && ! self::reste((int) $agence->id)
            && ! OwnerProfile::query()->where('agency_id', $agence->id)->active()->exists();
    }
}
