<?php

namespace Tests\Support;

use App\Models\Agency;
use App\Models\Enums\PlatformProfileLevel;

/**
 * Suspendre et lever comme la console : par ses routes, donc avec l'activité datée que lit `TempsDeSuspension`. Laisse
 * l'opérateur connecté : l'appelant repose son acteur ensuite.
 */
trait SuspensionDAgence
{
    use OperateursPlateforme;

    protected function suspendreParLaConsole(Agency $agence): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/agencies/{$agence->id}/suspend", ['reason' => 'Motif interne'])->assertOk();
    }

    protected function leverParLaConsole(Agency $agence): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/agencies/{$agence->id}/reinstate", ['reason' => 'Dossier régularisé'])->assertOk();
    }
}
