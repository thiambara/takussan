<?php

namespace App\Services\Membership;

use App\Models\Agency;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Lead\ContactLeadService;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Support\Collection;

/**
 * TCK-1318 (P126.05) — LA liste des admins d'une agence à qui l'on écrit : profil d'admin ACTIF
 * dans l'agence, et compte JOIGNABLE ({@see PrimaryPropertyContact::joignable()} : ni bloqué ni
 * supprimé). Elle s'écrivait six fois, et une seule écartait le compte bloqué.
 *
 * Chaque appelant garde son filtre propre (l'auteur du geste écarté, par exemple). Les délégués
 * du rôle `agency_admin` n'y sont pas : {@see ContactLeadService::agencyReaders()}
 * les ajoute là où ils comptent.
 */
final class AdminsDeLAgence
{
    /** @return Collection<int, User> */
    public static function destinataires(?int $agencyId): Collection
    {
        if ($agencyId === null) {
            return collect();
        }

        return AgencyAdminProfile::query()
            ->where('agency_id', $agencyId)
            ->active()
            ->with('user')
            ->get()
            ->pluck('user')
            ->filter(fn (?User $user): bool => PrimaryPropertyContact::joignable($user))
            ->unique('id')
            ->values();
    }

    /**
     * TCK-3533, TCK-3741 — le membre qui tient le dossier s'il est joignable et encore du personnel de l'agence, sinon
     * la liste ci-dessus : l'avis ne part ni à un compte fermé, ni à qui a quitté l'agence, ni à personne.
     *
     * @return Collection<int, User>
     */
    public static function membreSinonDestinataires(?User $membre, ?int $agencyId): Collection
    {
        if ($agencyId === null) {
            return collect();
        }

        return PrimaryPropertyContact::joignable($membre) && app(MembershipCapabilityResolver::class)->isStaffAt($membre, $agencyId)
            ? collect([$membre])
            : self::destinataires($agencyId);
    }

    /**
     * TCK-2185 (P225.01) — l'administrateur principal s'il est joignable, sinon la liste
     * ci-dessus : l'avis qu'on lui adressait ne part plus à un compte fermé, ni à personne quand
     * il a effacé le sien. Un administrateur principal joignable reste seul destinataire.
     *
     * @return Collection<int, User>
     */
    public static function principalSinonDestinataires(?Agency $agency): Collection
    {
        if ($agency === null) {
            return collect();
        }

        $principal = $agency->primaryAdmin;

        return PrimaryPropertyContact::joignable($principal)
            ? collect([$principal])
            : self::destinataires($agency->id);
    }
}
