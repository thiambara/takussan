<?php

namespace App\Http\Middleware;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Support\Security\DroitsSousSuspension;
use App\Support\Security\GestesDeLaPersonne;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * TCK-600 (ADR-0048 §3) — une agence suspendue se lit, elle ne s'écrit plus.
 *
 * Groupe `api`, après `ResolveActiveProfile`. TCK-3314 (P276.02, amendement du 2026-12-23) — une méthode non sûre
 * rend **423 `agency.suspended`** quand l'agence de l'OBJET que la route désigne ({@see AgenceDeLObjet}) est
 * `suspended`, qui que soit l'appelant ; sans objet, ou s'il n'est d'aucune agence, celle du profil actif. Le verrou ne
 * vaut que pour `suspended` : une agence `inactive` doit pouvoir se remettre en conformité.
 *
 * Passent, dans l'ordre :
 *  1. la console (`api/admin/*`), qui modère des agences suspendues et ne se juge pas sur l'espace actif (ADR-0144) ;
 *  2. les gestes de la personne ({@see GestesDeLaPersonne}), liste partagée avec `ResolveActiveProfile` ;
 *  3. même dans l'agence suspendue, payer et se désengager ({@see GestesDeLaPersonne::resteOuvertSousSuspension()}) ;
 *  4. le message donné à titre personnel, hors d'une agence suspendue.
 *
 * Second chemin : {@see MembershipCapabilityResolver} refuse les capacités d'écriture dans une agence suspendue.
 *
 * verif-600 O2 — le prestataire assigné n'a pas de profil d'agence : l'agence de l'intervention, ou du fil où il écrit,
 * le juge comme les autres. L'ajout d'une pièce par `POST /api/media` (cible dans le corps) est jugé par
 * `MediaController::authorizeAttach()` ; retirer une pièce d'intervention ne lui est ouvert dans aucun état
 * (`MediaPolicy::delete`).
 */
class EnsureAgencyWritable
{
    public function __construct(private readonly AgenceDeLObjet $agenceDeLObjet) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethodSafe() || $request->is('api/admin/*') || GestesDeLaPersonne::passeToujours($request)) {
            return $next($request);
        }

        $user = $request->user();
        if ($user instanceof User && GestesDeLaPersonne::resteOuvertSousSuspension($request, $user)) {
            return $next($request);
        }

        $agences = $this->agencesJugees($request, $user);
        $suspendue = $agences === [] ? null
            : Agency::query()->whereKey($agences)->where('status', AgencyStatus::Suspended)->value('id');
        if ($suspendue !== null) {
            throw DroitsSousSuspension::refus($user, (int) $suspendue);
        }

        return $next($request);
    }

    /** @return list<int> */
    private function agencesJugees(Request $request, ?User $user): array
    {
        $visees = $this->agenceDeLObjet->visees($request);
        if ($visees !== []) {
            return $visees;
        }

        if ($user !== null) {
            if (GestesDeLaPersonne::aTitrePersonnel($request, $user)) {
                return [];
            }
            $logement = $this->agenceDuLogementSignale($request, $user);
            if ($logement !== null) {
                return [$logement];
            }
        }

        $duProfil = $request->activeProfile()?->agency_id ?? null;

        return $duProfil === null ? [] : [(int) $duProfil];
    }

    /**
     * Signaler une panne chez soi : le bien est dans le corps, la route ne le désigne pas. Ne vaut que pour le locataire
     * en place, la règle de `MaintenanceRequestController::store` ; pour tout autre, l'agence du profil actif.
     */
    private function agenceDuLogementSignale(Request $request, User $user): ?int
    {
        $bien = $request->input('property_id');
        if (! $request->routeIs('maintenance-requests.store') || filter_var($bien, FILTER_VALIDATE_INT) === false) {
            return null;
        }

        $agence = Property::query()->whereKey((int) $bien)
            ->whereHas('leases', fn ($bail) => $bail
                ->whereIn('status', User::ACTIVE_TENANT_LEASE_STATUSES)
                ->whereHas('tenant', fn ($locataire) => $locataire->where('user_id', $user->id)))
            ->value('agency_id');

        return $agence === null ? null : (int) $agence;
    }
}
