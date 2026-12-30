<?php

namespace App\Http\Controllers\Api\Me;

use App\Http\Controllers\Base\Controller;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Services\Membership\MembershipCapabilityResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-279 — `GET /api/me/capabilities` : ce que l'utilisateur courant peut
 * faire, dans l'agence courante.
 *
 * ## Pourquoi cet endpoint existe
 *
 * Le front doit remplacer ses gardes `isAdmin(user.roles)` — qui raisonnent
 * sur un TYPE de profil — par `useCan(Capability)`, qui raisonne sur une
 * capacité. Sans cette réponse, le hook n'a rien à lire : `UserResource`
 * expose `roles` (les types de profils) et **pas** les capacités.
 *
 * ## Ce qu'il n'est PAS
 *
 * ⚠️ **Ce n'est pas une autorisation, c'est un affichage.** Il sert à ne pas
 * proposer un bouton qui rendra 403 — jamais à décider si l'action est permise.
 * Cette décision reste entière côté serveur, dans les policies : un front qui
 * ment ne doit rien pouvoir ouvrir. Toute lecture de cette réponse qui
 * remplacerait une vérification serveur serait une régression.
 *
 * ## L'agence
 *
 * Résolue dans l'ordre du dépôt : `?agency_id` explicite (refusé si
 * l'utilisateur n'y a pas de profil), puis le profil actif
 * (`ResolveActiveProfile`), puis rien — auquel cas seules les capacités
 * plateforme s'expriment, ce qui est exactement le cas d'un super-admin.
 */
class MeCapabilityController extends Controller
{
    public function __construct(
        private readonly MembershipCapabilityResolver $resolver,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $agency = $this->resolveAgency($request);

        // TCK-457 — une PASSE pour les 45 capacités, et non 45 résolutions
        // indépendantes. `canActAt()` rechargeait les délégations du couple
        // `(user, agence)` à chaque capacité refusée en propre : 45 `SELECT`
        // mesurés ici, plus 45 sur `agency_roles`. `filterAllowed()` les
        // charge une fois pour la passe — et ne retient RIEN au-delà, ce qui
        // est ce qui le sépare d'un cache (cf. son docblock).
        //
        // ⚠ Ne pas revenir à la boucle sur `canActAt()` « pour la lisibilité » :
        // c'est le site d'appel qui justifie la méthode groupée, et il est le
        // seul du dépôt à balayer le catalogue entier.
        $granted = array_map(
            static fn (Capability $capability): string => $capability->value,
            $this->resolver->filterAllowed($user, Capability::cases(), $agency),
        );

        // TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — ce qui se LIT. Les deux questions n'ont de
        // réponse différente que dans une agence suspendue : la seconde passe ne se paie que là.
        $lisibles = $agency?->status === AgencyStatus::Suspended
            ? array_map(
                static fn (Capability $capability): string => $capability->value,
                $this->resolver->filterAllowed($user, Capability::cases(), $agency, enLecture: true),
            )
            : $granted;

        return $this->json([
            'data' => [
                'agency_id' => $agency?->id,
                'capabilities' => $granted,
                'reading_capabilities' => $lisibles,
            ],
        ]);
    }

    /**
     * ⚠️ Un `?agency_id` que l'utilisateur ne possède pas retombe sur `null`,
     * il ne lève pas : la réponse dit alors « aucune capacité dans cette
     * agence », ce qui est la vérité. Lever 403 ici transformerait une
     * question d'affichage en énumération — on apprendrait, par le code de
     * statut, quelles agences existent.
     */
    private function resolveAgency(Request $request): ?Agency
    {
        $explicit = $request->integer('agency_id');
        if ($explicit > 0) {
            $user = $request->user();
            // `hasProfileAt()` exige un TYPE de profil ; la question ici est
            // « un profil, n'importe lequel ». On compose les prédicats déjà
            // écrits plutôt que d'interroger les tables à la main.
            // TCK-587 — APPARTENANCE : un membre suspendu reçoit une liste vide de capacités (le
            // résolveur ne compte plus ses profils), pas un refus.
            $member = $user->hasProfileAt((int) $explicit, AgencyAdminProfile::class)
                || $user->hasProfileAt((int) $explicit, AgentProfile::class)
                || $user->hasProfileAt((int) $explicit, OwnerProfile::class)
                || $user->isProviderAt($explicit);

            return $member ? Agency::query()->find($explicit) : null;
        }

        $profile = $request->activeProfile();

        return $profile?->agency_id ? Agency::query()->find($profile->agency_id) : null;
    }
}
