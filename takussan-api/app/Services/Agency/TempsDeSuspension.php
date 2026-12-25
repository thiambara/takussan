<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;

/**
 * TCK-3607 (ADR-0048, amendement du 2026-12-25) — l'agence est-elle suspendue ? Pour ce qui n'est pas une requête du
 * groupe `api` jugée par `EnsureAgencyWritable` : un lien sans session, une tâche planifiée.
 */
class TempsDeSuspension
{
    public function estSuspendue(?int $agence): bool
    {
        return $agence !== null
            && Agency::query()->whereKey($agence)->where('status', AgencyStatus::Suspended)->exists();
    }
}
