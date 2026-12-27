<?php

namespace App\Services\Dashboard;

use App\Contracts\DashboardMetrics;
use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Dashboard\Adapters\AgencyMeMetrics;
use App\Services\Dashboard\Adapters\AgentMeMetrics;
use App\Services\Dashboard\Adapters\OwnerMeMetrics;
use App\Services\Dashboard\Adapters\TenantMeMetrics;
use App\Services\Property\BailleurDuBien;

/**
 * Picks the right DashboardMetrics adapter for GET /api/dashboard/me.
 *
 * Priority (per TCK-032 contract, amended by TCK-595 and TCK-3950):
 *   1. super_admin with agency_id                     → agency view
 *   2. active profile is an owner profile             → owner view (ADR-0096)
 *   3. agency_admin of a `standard` agency            → agency view
 *   4. agency_admin of an `individual` agency (host)  → owner view
 *   5. agent with agency                              → agent view
 *   6. owner role OR landlord of a property (BailleurDuBien, TCK-2275) → owner view
 *   7. anyone else                                    → tenant view, never null
 *
 * TCK-595 — l'hôte créé par « Publier » est `agency_admin` + `owner` d'une agence `individual`
 * (`docs/features.md` §2.5 réserve le tableau de bord d'agence aux agences `standard`) : il atterrissait
 * sur des chiffres d'agence cross-équipe qui ne le concernent pas. Et un compte sans fiche `Customer`
 * (la fiche ne naît qu'à la première réservation ou au premier contact) recevait 404 et l'état vide
 * générique, au lieu de son accueil de client.
 *
 * super_admin without agency_id falls through to the owner view when he owns properties, otherwise
 * to the tenant view.
 */
class DashboardRoleResolver
{
    public function __construct(
        private readonly AgencyMeMetrics $agency,
        private readonly AgentMeMetrics $agent,
        private readonly OwnerMeMetrics $owner,
        private readonly TenantMeMetrics $tenant,
    ) {}

    public function resolve(User $user): DashboardMetrics
    {
        $agencyId = $user->agency_id;

        if ($agencyId !== null && $user->agitEnConsole()) {
            return $this->agency;
        }

        // TCK-3950 (P342.05, ADR-0096) — l'espace ouvert décide : le personnel aussi bailleur, sous son
        // profil de bailleur, a l'accueil du bailleur, sur ses seuls biens.
        if ($user->activeProfile() instanceof OwnerProfile) {
            return $this->owner;
        }

        if ($agencyId !== null && $user->isAgencyAdminAt((int) $agencyId)) {
            $kind = Agency::query()->whereKey($agencyId)->value('kind');

            if (($kind instanceof AgencyKind ? $kind : AgencyKind::tryFrom((string) $kind)) === AgencyKind::Individual) {
                return $this->owner;
            }

            // TCK-617 (décision du porteur, 2026-11-16) — sans `reports.view_agency`
            // (`AgencyPolicy::viewReports`), l'admin d'agence ne lit que SES chiffres non financiers,
            // comme un agent (visites, tâches, clients, biens qu'il gère) : jamais le portefeuille ni
            // l'activité de toute l'agence. Avec la capacité, la vue d'agence est inchangée.
            $agency = Agency::query()->find($agencyId);

            return $agency !== null && $user->can('viewReports', $agency) ? $this->agency : $this->agent;
        }

        if ($agencyId !== null && $user->isAgentAt((int) $agencyId)) {
            return $this->agent;
        }

        // TCK-2275 (P232.01) — « possède des biens » se juge par `BailleurDuBien` : l'agent suspendu
        // ou retiré qui a saisi un bien d'agence n'en est pas le bailleur, et tombe sur la vue client.
        if (($agencyId !== null && $user->isOwnerAt((int) $agencyId))
            || BailleurDuBien::restreindre(Property::query(), $user)->exists()) {
            return $this->owner;
        }

        // TCK-595 — tout le reste est un client, fiche `Customer` ou non (TCK-278 : `customer` est
        // un rôle dérivé, le plancher de toute identité authentifiée).
        return $this->tenant;
    }
}
