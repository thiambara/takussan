<?php

namespace App\Http\Controllers\Api\Agency;

use App\Http\Controllers\Base\Controller;
use App\Http\Resources\IncludedUserResource;
use App\Models\Agency;
use App\Models\Lease;
use App\Models\TenantOnboardingChecklist;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * TCK-266 — Console agence : queue des locataires dont l'onboarding
 * traîne (EDL d'entrée non signé > 7 j).
 *
 * `GET /api/agencies/{agency}/tenant-onboarding-pending`
 *
 * Réservée au PERSONNEL de l'agence — `agent` / `agency_admin`.
 * Le bailleur (`OwnerProfile`) en est exclu : c'est une file de relance interne, et c'est ce que déclarent la route (TCK-266), le menu
 * et la garde de page du front. Cf. TCK-378 (revue).
 *
 * Filtré par agence (jointure `leases.agency_id`) et par retard
 * (`TenantOnboardingChecklist::scopePending()` : sept jours après la création de la
 * liste ET après l'entrée dans les lieux, TCK-3545). Trié par défaut sur `created_at` asc (les
 * plus anciens en premier — ceux qu'il faut relancer en priorité).
 * Spatie HasQueryBuilder : le front peut surcharger sort/include si
 * besoin via les query params habituels.
 */
class TenantOnboardingPendingController extends Controller
{
    public function index(Request $request, Agency $agency): JsonResponse
    {
        // TCK-378 (revue) — le PERSONNEL de l'agence, le bailleur EXCLU.
        //
        // TCK-3434 (P290.06, ADR-0031 § 1) — jugé par `staffAgencyId()` : un profil actif, dans l'espace
        // ouvert. Les profils lus ici sans `active()` ouvraient la file à un administrateur suspendu, et
        // celle de A sous l'espace B, où la fiche du bail rend 403.
        //
        // `isOwnerAt()` figurait ici et n'aurait pas dû : cette file est un écran de
        // relance INTERNE. Le bailleur n'y a aucun rôle — la route le déclare depuis
        // TCK-266, le menu ne la lui montre pas, et `assertCanReachAgencyStaffArea`
        // (front) l'en écarte. Une garde de rendu devant une API qui répond 200 ne
        // protège rien : le contenu part sur le réseau. Mesuré avant correctif :
        // un simple `OwnerProfile` sur l'agence obtenait 200 et les lignes de la file.
        abort_unless($request->user()->staffAgencyId() === $agency->id, Response::HTTP_FORBIDDEN);

        // TCK-2642 — la règle « en attente » vit dans `TenantOnboardingChecklist::scopePending()`, que
        // lit aussi `filter[onboarding_pending]` de la liste des baux.
        $base = TenantOnboardingChecklist::query()
            ->pending()
            ->whereIn('lease_id', Lease::query()
                ->where('agency_id', $agency->id)
                ->select('id'));

        $query = TenantOnboardingChecklist::buildQuery($base, $request)
            ->defaultSort('created_at');

        $perPage = max(1, min($request->integer('per_page', 20), 100));

        $page = $query->paginate($perPage);

        // TCK-693 — le `User` inclus sort par sa projection fixe, jamais en ligne `users` entière.
        IncludedUserResource::preload($page->items());

        // P21.06 (TCK-904) — l'enveloppe canonique (TCK-304), et non le paginateur Laravel brut.
        return $this->paginated($page, array_map(IncludedUserResource::inParent(...), $page->items()));
    }
}
