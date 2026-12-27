<?php

namespace App\Services\Membership;

use App\Models\Agency;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Billing\QuotaResolver;
use App\Support\AgencyKindGuard;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3644 (P310.03, P310.04) — LA règle du changement de rôle système d'un membre, pour ses deux portes :
 * `PUT /api/users/{u}/role` et `PUT /api/agencies/{a}/members/{u}/role`. Chaque contrôleur en portait une copie, et
 * chacune avait oublié des refus de l'autre : l'administrateur principal et le membre suspendu d'un côté, l'agence
 * individuelle de l'autre.
 *
 * Le rôle est la présence d'un profil polymorphe (règle 5 du models-spec) : on retire le profil du personnel que le
 * rôle demandé remplace, et on matérialise celui demandé. TCK-3692 (P310.01 ; ADR-0031, amendement du 2026-12-25,
 * point 3) — le profil de bailleur n'est jamais retiré ici : seul son départ (ADR-0108) y met fin. L'appelant garde l'autorisation et l'appartenance de la cible, dont les
 * réponses diffèrent selon la route.
 */
class ChangementDeRole
{
    public function __construct(
        private readonly OctroiDeRole $octroi,
        private readonly AgencyMemberRemovalService $retrait,
    ) {}

    /** @param  'agency_admin'|'agent'|'owner'  $role */
    public function appliquer(User $auteur, Agency $agence, User $membre, string $role): void
    {
        // TCK-392, TCK-449 — une agence `individual` n'a qu'un administrateur et pas d'équipe.
        AgencyKindGuard::ensureCanFormTeam($agence);

        $agencyId = (int) $agence->id;
        $this->exigerModifiable($auteur, $agence, $membre, $role);
        // TCK-3507 (P291.05) — affecter un rôle n'accorde que ce que l'auteur tient.
        $this->octroi->exigerPourLeRoleSysteme($auteur, $agence, $membre, $role);

        DB::transaction(function () use ($auteur, $agence, $membre, $agencyId, $role): void {
            if ($this->retireUnAdmin($membre, $role, $agencyId)) {
                // TCK-664 — le dernier admin joignable, compté SOUS VERROU de la ligne parent : verrouiller
                // les profils existants ne sérialiserait pas deux rétrogradations croisées.
                Agency::query()->whereKey($agencyId)->lockForUpdate()->first();
                abort_code_unless(MembresJoignables::unAutreAdministrateur($agencyId, $membre), 422, 'user.role_last_admin');
                MembresJoignables::refuserLeDernierGestionnaire($agence, $membre);
            }

            match ($role) {
                'agency_admin' => $this->rendreAdmin($membre, $agencyId),
                'agent' => $this->rendreAgent($membre, $agencyId),
                'owner' => $this->rendreBailleur($auteur, $agence, $membre),
            };
        });
    }

    /**
     * TCK-664 (P03.01) — les gardes des voies sœurs (AgencyMemberRemovalService,
     * TeamMemberSuspensionService). Vers `owner`, l'administrateur principal et le dernier admin se jugent par le
     * retrait ({@see self::rendreBailleur()}, TCK-3694). Ici : on ne change pas son propre rôle, on ne retire pas le profil
     * admin de l'administrateur principal, et un membre dont un profil dans l'agence n'est pas
     * actif (suspendu, inactif, en attente, archivé, bloqué) ne change pas de rôle — sans quoi la
     * promotion lui rendrait un profil actif neuf ; le bailleur parti encore actif dans l'équipe n'en est pas un. TCK-3705 — rétrograder un administrateur se juge par
     * {@see AdministrateurReserve}. Le dernier admin se juge sous verrou, plus haut.
     */
    private function exigerModifiable(User $auteur, Agency $agence, User $membre, string $role): void
    {
        abort_code_if($auteur->id === $membre->id, 422, 'user.role_change_self');

        $principal = $agence->primary_admin_id;
        abort_code_if(
            $principal !== null && (int) $principal === $membre->id && $this->retireUnAdmin($membre, $role, (int) $agence->id),
            422,
            'user.role_primary_admin',
        );
        if ($role !== 'agency_admin') {
            AdministrateurReserve::exiger($agence, $membre, $auteur);
        }

        $statuts = fn (string $profil) => $profil::query()
            ->where('user_id', $membre->id)
            ->where('agency_id', $agence->id)
            ->pluck('status');
        $personnel = $statuts(AgentProfile::class)->merge($statuts(AgencyAdminProfile::class));
        $bailleur = $statuts(OwnerProfile::class);
        // TCK-3980 (P342.07 ; ADR-0108, amendement du 2026-12-26) — le bailleur parti qui tient encore un profil ACTIF du
        // personnel n'est pas un membre suspendu ; vers `owner`, son départ reste sans retour (ADR-0108 § 9).
        if ($role !== 'owner' && $personnel->contains(fn ($s): bool => $s->value === 'active')) {
            $bailleur = $bailleur->reject(fn (OwnerProfileStatus $s): bool => $s === OwnerProfileStatus::Inactive);
        }
        $inactif = $personnel->merge($bailleur)->contains(fn ($s): bool => $s->value !== 'active');
        abort_code_if($inactif, 422, 'user.role_member_not_active');
    }

    /** Vers `agent` seulement : vers `owner`, c'est le retrait qui supprime le profil d'administrateur et le garde. */
    private function retireUnAdmin(User $membre, string $role, int $agencyId): bool
    {
        return $role === 'agent'
            && $membre->agencyAdminProfiles()->where('agency_id', $agencyId)->exists();
    }

    private function rendreAdmin(User $membre, int $agencyId): void
    {
        $membre->agentProfiles()->where('agency_id', $agencyId)->delete();
        ProfileMaterializer::materializeOrRestore(
            AgencyAdminProfile::class,
            ['user_id' => $membre->id, 'agency_id' => $agencyId],
            ['status' => AgencyAdminProfileStatus::Active->value],
        );
    }

    private function rendreAgent(User $membre, int $agencyId): void
    {
        // P382.01 (TCK-4082) — un membre qui n'était pas agent prend une place de l'offre.
        if (! $membre->agentProfiles()->where('agency_id', $agencyId)->where('status', AgentProfileStatus::Active)->exists()) {
            app(QuotaResolver::class)->assertCanAddAgent($agencyId);
        }
        $membre->agencyAdminProfiles()->where('agency_id', $agencyId)->delete();
        ProfileMaterializer::materializeOrRestore(
            AgentProfile::class,
            ['user_id' => $membre->id, 'agency_id' => $agencyId],
            ['status' => AgentProfileStatus::Active->value],
        );
    }

    /**
     * TCK-3694 (P310.02) — passer bailleur, c'est sortir de l'équipe : par le retrait, avec ses refus (administrateur
     * principal, dernier administrateur, portefeuille non transmis), son journal et ce qu'il éteint. Un membre qui n'est
     * que bailleur n'a rien à quitter.
     */
    private function rendreBailleur(User $auteur, Agency $agence, User $membre): void
    {
        $agencyId = (int) $agence->id;
        if ($membre->hasProfileAt($agencyId, AgentProfile::class) || $membre->hasProfileAt($agencyId, AgencyAdminProfile::class)) {
            $this->retrait->remove($agence, $membre, $auteur);
        }
        ProfileMaterializer::materializeOrRestore(
            OwnerProfile::class,
            ['user_id' => $membre->id, 'agency_id' => $agencyId],
        );
    }
}
