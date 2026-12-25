<?php

namespace App\Services\Maintenance;

use App\Jobs\EscalateUrgentMaintenanceJob;
use App\Models\Agency;
use App\Models\MaintenanceRequest;
use App\Services\Agency\PresenceDansLAgence;
use App\Support\Security\DroitsSousSuspension;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;

/**
 * TCK-3730 (P318.03 ; ADR-0048, amendement du 2026-12-25, point 4) — une panne urgente dans une agence `inactive` sans aucun
 * personnel actif part à l'assistance Takussan (réglage `support.email`) : à l'alerte comme à l'escalade
 * ({@see EscalateUrgentMaintenanceJob}).
 */
final class UrgenceSansPersonnel
{
    /** L'assistance, si l'urgence lui revient ; `null` quand l'agence a quelqu'un, ou que le réglage est vide. */
    public static function assistance(?Agency $agency, MaintenanceRequest $demande): ?AnonymousNotifiable
    {
        if ($agency === null || ! PresenceDansLAgence::fermeeSansPersonnel((int) $agency->id)) {
            return null;
        }
        $email = DroitsSousSuspension::contact()['email'];
        if ($email === null) {
            Log::warning('Intervention urgente dans une agence fermée sans personnel, et aucune adresse d\'assistance réglée (support.email)', [
                'maintenance_request_id' => $demande->id,
                'agency_id' => $agency->id,
            ]);

            return null;
        }

        return Notification::route('mail', $email);
    }
}
