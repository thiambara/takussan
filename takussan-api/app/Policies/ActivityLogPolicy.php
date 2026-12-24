<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\User;

class ActivityLogPolicy
{
    /**
     * TCK-2260 (P116.07, ADR-0003, amendement du 2026-10-24) — le journal d'audit de l'agence (liste,
     * historique d'un objet) : l'admin de l'agence ET `reports.view_agency` à cette agence, comme les
     * autres chiffres de l'agence. Le prédicat était recopié dans `AuditLogController` et
     * `IndexAuditLogRequest` ; ils l'appellent. Le super-admin passe ici et par `Gate::before`.
     */
    public function viewAny(User $user): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        return $this->litLeJournalDe($user, $user->agency_id === null ? null : (int) $user->agency_id);
    }

    public function export(User $user): bool
    {
        return $this->viewAny($user);
    }

    /**
     * TCK-3323 (P275.02, ADR-0099) — l'export différé se rejuge pour le couple demandeur et agence de la DEMANDE,
     * au début du travail et au téléchargement : ni l'espace actif ni la console n'y comptent.
     */
    public function exportOf(User $user, int $agencyId): bool
    {
        return $this->litLeJournalDe($user, $agencyId);
    }

    private function litLeJournalDe(User $user, ?int $agencyId): bool
    {
        if ($agencyId === null || ! $user->isAgencyAdminAt($agencyId)) {
            return false;
        }

        $agency = Agency::query()->find($agencyId);

        return $agency !== null && $user->canActAt(Capability::ReportsViewAgency, $agency);
    }
}
