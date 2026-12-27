<?php

namespace App\Services\Invitation;

use App\Models\Agency;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Policies\AgentProfilePolicy;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Billing\QuotaResolver;
use App\Services\Calendar\CalendarFeedService;
use App\Support\AgencyKindGuard;
use App\Support\CaseInsensitive;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * TCK-258 — orchestrates the agent invitation / suspension / removal
 * flow from the agency-side "Équipe" surface.
 *
 * Wraps {@see InvitationService} so the per-role business rules live
 * in *one* dedicated entry point instead of leaking into the generic
 * invitation controller:
 *
 *  - `Agency.kind === standard` gate (TCK-248). `individual` agencies
 *    don't have a team — they are sole-host.
 *  - `manage_team` gate, scoped to the agency (TCK-278 — a profile-based
 *    check, not a spatie permission on a team_id: the package is
 *    uninstalled, ADR-0002). Held by `agency_admin`, optionally delegated
 *    to a senior agent via {@see RoleDelegation}.
 *  - Pre-creates an `AgentProfile` in `AgentProfileStatus::Draft` linked
 *    to the agency. The first/last/phone payload lands in `metadata`, and
 *    stays there: acceptance writes nothing of it onto the `User` (a new
 *    account takes the names typed at acceptance). P234.04 (TCK-2280) — the
 *    phone typed by the agency is a datum of the agency's record, never
 *    the account's number.
 *  - Conflict guard: if the email already maps to an active AgentProfile
 *    in this agency (i.e. the agent has already accepted), throws 409.
 *  - Activity log: `agent_invited`, `agent_suspended`, `agent_removed`.
 */
class AgentInvitationService
{
    public const PERMISSION = 'manage_team';

    /**
     * Roles assignable when inviting through the team management surface.
     *
     * P242.01 (TCK-2365, décision du porteur du 2026-10-25 ; ADR-0031) — `agency_admin` y entre :
     * un compte existant ne rejoint l'équipe que par l'invitation, au rôle agent ou administrateur
     * (`POST /agencies/{id}/members`, qui l'activait sans accord, est retirée). Inviter un
     * administrateur se juge en plus par `AgencyPolicy::changeMemberRole` ({@see self::invite()}).
     *
     * P234.01 (TCK-2280, décision du porteur du 2026-10-25) — `agent_senior` et
     * `agent_manager` sont retirés : `metadata.invited_role` n'avait aucun lecteur, et le
     * membre entrait avec le rôle système « Agent » quel que soit le choix. Le rôle se
     * réaffecte après l'acceptation (`/app/agency/roles`). Les invitations déjà émises sous
     * ces rôles s'acceptent toujours : ils restent dans
     * {@see InvitationService::INVITABLE_TYPE_BY_ROLE} et la liste de `finalizeAccept`.
     */
    public const ALLOWED_ROLES = ['agent', 'agency_admin'];

    public function __construct(private readonly InvitationService $invitations) {}

    /**
     * @param  array{email?:string|null, role:string, first_name:string, last_name:string, phone?:string|null, delivery?:string|null}  $data
     *
     * @throws HttpException 403 if agency.kind != standard or inviter
     *                       lacks the `manage_team` permission.
     * @throws HttpException 409 if a User+AgentProfile already exists
     *                       in this agency for the email.
     * @throws ValidationException 422 if the role is not in the allowed
     *                             set.
     */
    public function invite(Agency $agency, User $inviter, array $data): Invitation
    {
        $this->assertAgencyCanInvite($agency);
        $this->assertInviterCanManageTeam($inviter, 'invite', [AgentProfile::class, $agency]);

        // TCK-589 — e-mail facultatif quand un numéro est donné (drapeau
        // `auth.phone_login.enabled`) : l'invitation part alors par SMS.
        $email = filled($data['email'] ?? null) ? CaseInsensitive::fold(trim((string) $data['email'])) : null;
        $role = (string) ($data['role'] ?? 'agent');

        if (! in_array($role, self::ALLOWED_ROLES, true)) {
            throw ValidationException::withMessages([
                'role' => [__('team.invite.errors.invalid_role')],
            ])->status(422);
        }

        // P242.01 (TCK-2365) — inviter au rôle d'administrateur confère ce que le changement de rôle
        // juge par `team.assign_role` (TCK-1498) : même règle, comme le rattachement retiré
        // (TCK-2205). L'administrateur principal la garde sans la capacité.
        if ($role === 'agency_admin') {
            $this->assertInviterCanManageTeam($inviter, 'changeMemberRole', $agency);
        }

        if ($email !== null) {
            $this->assertNoActiveAgentInAgency($agency, $email);
        } else {
            $this->assertRecipientIsNotAgentInAgency($agency, $this->cleanString($data['phone'] ?? null));
        }

        return DB::transaction(function () use ($agency, $inviter, $email, $role, $data): Invitation {
            app(QuotaResolver::class)->assertCanInviteAgent($agency);
            $profile = AgentProfile::query()->create([
                'user_id' => null,
                'agency_id' => $agency->id,
                'status' => AgentProfileStatus::Draft->value,
                'metadata' => [
                    'email' => $email,
                    'first_name' => trim((string) ($data['first_name'] ?? '')),
                    'last_name' => trim((string) ($data['last_name'] ?? '')),
                    'phone' => $this->cleanString($data['phone'] ?? null),
                    'invited_role' => $role,
                    'invited_by' => $inviter->id,
                ],
            ]);

            $invitation = $this->invitations->send([
                'email' => $email,
                'phone' => $this->cleanString($data['phone'] ?? null),
                'role' => $role,
                'invitable_type' => AgentProfile::class,
                'invitable_id' => $profile->id,
                'agency_id' => $agency->id,
                'metadata' => [
                    'first_name' => trim((string) ($data['first_name'] ?? '')),
                    'last_name' => trim((string) ($data['last_name'] ?? '')),
                ],
                // TCK-2927 (ADR-0123) — `share` : aucun envoi, le lien est rendu à l'invitant.
                'delivery' => $data['delivery'] ?? null,
            ], $inviter);

            activity('Invitation')
                ->performedOn($invitation)
                ->causedBy($inviter)
                ->withProperties([
                    'inviter_id' => $inviter->id,
                    'agency_id' => $agency->id,
                    'target_email' => $email,
                    'agent_profile_id' => $profile->id,
                    'role' => $role,
                    // TCK-2927 (ADR-0123) — le canal, jamais le jeton ni le lien.
                    'delivery' => $invitation->estPartagee() ? Invitation::DELIVERY_SHARE : null,
                ])
                ->event('agent_invited')
                ->log('agent_invited');

            return $invitation;
        });
    }

    /**
     * TCK-2927 (ADR-0123 § 2) — un lien neuf pour une invitation d'équipe, que l'invitant partage
     * lui-même : le jeton est renouvelé (l'ancien lien cesse de marcher), rien n'est envoyé. Seulement
     * pour une invitation adressée à un numéro sans e-mail : l'acceptation par code poserait cet e-mail
     * vérifié (ADR-0094 § 6) sans qu'aucun message y soit arrivé. L'accès est jugé par le contrôleur
     * (`InvitationPolicy::resend`), comme la relance ; le type d'agence et l'invitation d'un
     * administrateur, ici, comme à l'émission.
     *
     * @throws ValidationException 422 pour une invitation hors équipe, ou adressée à un e-mail
     */
    public function renewShareLink(Invitation $invitation, User $actor): Invitation
    {
        if ($invitation->invitable_type !== AgentProfile::class || $invitation->email !== null || blank($invitation->phone)) {
            throw ValidationException::withMessages([
                'invitation' => [__('invitations.errors.cannot_share')],
            ])->status(422);
        }

        $agency = $invitation->agency;
        if ($agency !== null) {
            $this->assertAgencyCanInvite($agency);
            // Le lien est un secret rendu à l'appelant : la règle de l'émission, pas seulement celle de la relance.
            $this->assertInviterCanManageTeam($actor, 'invite', [AgentProfile::class, $agency]);
            if ($invitation->role === 'agency_admin') {
                $this->assertInviterCanManageTeam($actor, 'changeMemberRole', $agency);
            }
        }

        return $this->invitations->renewShareLink($invitation, $actor);
    }

    /**
     * Toggle suspension on an existing agent profile. When `$active` is
     * true, the profile is reactivated (status → active). Activity log
     * captures `agent_suspended` or `agent_reactivated` accordingly.
     */
    public function suspend(AgentProfile $profile, User $actor, bool $active = false): AgentProfile
    {
        $agency = $profile->agency;
        if ($agency !== null) {
            $this->assertAgencyCanInvite($agency);
            $this->assertInviterCanManageTeam($actor, 'suspend', $profile);
        }

        $newStatus = $active
            ? AgentProfileStatus::Active->value
            : AgentProfileStatus::Suspended->value;

        DB::transaction(function () use ($profile, $actor, $newStatus, $active): void {
            // P382.01 (TCK-4082) — réactiver reprend une place de l'offre.
            if ($active && $profile->agency_id !== null && $profile->status !== AgentProfileStatus::Active) {
                app(QuotaResolver::class)->assertCanAddAgent((int) $profile->agency_id);
            }
            $profile->forceFill(['status' => $newStatus])->save();
            // TCK-617 (décision du porteur, 2026-11-16) — suspendu, il n'est plus personnel de
            // l'agence : son lien d'agenda tombe par écriture, et ne revit pas à la réactivation.
            if (! $active && $profile->user !== null && $profile->agency_id !== null) {
                app(CalendarFeedService::class)->revokeUnlessStaff($profile->user, (int) $profile->agency_id);
            }

            activity('Invitation')
                ->performedOn($profile)
                ->causedBy($actor)
                ->withProperties([
                    'actor_id' => $actor->id,
                    'agency_id' => $profile->agency_id,
                    'agent_profile_id' => $profile->id,
                ])
                ->event($active ? 'agent_reactivated' : 'agent_suspended')
                ->log($active ? 'agent_reactivated' : 'agent_suspended');
        });

        return $profile->fresh();
    }

    /**
     * Soft-delete the agent profile so the historique reste consultable.
     * The user account itself is left untouched — only the membership in
     * this agency is archived.
     */
    public function remove(AgentProfile $profile, User $actor, bool $leaveUnassigned = false): void
    {
        $agency = $profile->agency;
        if ($agency !== null) {
            $this->assertAgencyCanInvite($agency);
            $this->assertInviterCanManageTeam($actor, 'delete', $profile);
        }

        // TCK-591 §8 — un membre rattaché à un compte se retire par LE chemin de retrait (gardes,
        // journal `Membership`, portefeuille, flux). Seule une invitation jamais acceptée (profil
        // sans compte) garde la suppression directe ci-dessous : elle n'a rien laissé derrière elle.
        if ($agency !== null && $profile->user !== null) {
            app(AgencyMemberRemovalService::class)->remove($agency, $profile->user, $actor, $leaveUnassigned);

            return;
        }

        DB::transaction(function () use ($profile, $actor): void {
            // P271.04 (TCK-3315) — le profil verrouillé d'abord, puis son invitation : l'ordre de l'acceptation.
            AgentProfile::query()->whereKey($profile->getKey())->lockForUpdate()->first();
            $this->invitations->revokeOpenForInvitable($profile, $actor);

            activity('Invitation')
                ->performedOn($profile)
                ->causedBy($actor)
                ->withProperties([
                    'actor_id' => $actor->id,
                    'agency_id' => $profile->agency_id,
                    'agent_profile_id' => $profile->id,
                ])
                ->event('agent_removed')
                ->log('agent_removed');

            $profile->delete();
        });
    }

    /**
     * Throws 403 if the agency is not `standard`. Individual agencies
     * are sole-host (TCK-248) and don't manage a team.
     *
     * TCK-449 (AC5) — la règle est celle d'{@see AgencyKindGuard::canFormTeam()},
     * et non plus une copie locale. Le rattachement direct
     * (`AgencyController::addAgent()`) lisait la sienne, mot pour mot ; c'est
     * la copie qui manquait au cinquième chemin qui a produit TCK-449.
     */
    protected function assertAgencyCanInvite(Agency $agency): void
    {
        AgencyKindGuard::ensureCanFormTeam($agency);
    }

    /**
     * Throws 403 unless {@see AgentProfilePolicy} grants `$ability` — `invite` on the agency,
     * `suspend` or `delete` on the profile.
     *
     * TCK-819 (P22.03) — la règle était recopiée ici, et la copie avait déjà divergé de la policy
     * (qui refuse d'abord par `AgencyKindGuard`). Le service appelle désormais la policy, par la
     * Gate : le super-admin passe par `Gate::before`, comme partout ailleurs. Seule la FORME reste
     * propre au service : un 403 avec son message, là où la policy rend un booléen.
     *
     * @param  mixed  $arguments  le second argument de `Gate::allows()`
     */
    protected function assertInviterCanManageTeam(User $actor, string $ability, mixed $arguments): void
    {
        if (Gate::forUser($actor)->denies($ability, $arguments)) {
            throw new HttpException(403, __('team.invite.errors.permission_denied'));
        }
    }

    /**
     * Throws 409 if an AgentProfile already exists for this email in the
     * agency *with a User attached* (i.e. the agent has already accepted
     * a previous invitation).
     */
    protected function assertNoActiveAgentInAgency(Agency $agency, string $email): void
    {
        $existing = AgentProfile::query()
            ->where('agency_id', $agency->id)
            ->whereHas('user', function ($query) use ($email): void {
                $query->whereRaw(CaseInsensitive::sql('email').' = ?', [CaseInsensitive::fold($email)]);
            })
            ->first();

        if ($existing !== null) {
            throw new HttpException(
                409,
                __('team.invite.errors.already_member', ['profile_id' => $existing->id]),
            );
        }
    }

    /**
     * P234.03 (TCK-2280) — sans e-mail, le destinataire est le compte qui a VÉRIFIÉ ce numéro
     * ({@see InvitationService::recipientAccount()}) : déjà agent de l'agence, même 409 que par
     * e-mail. Sans ce refus, le SMS partait et l'acceptation heurtait `unique(user_id, agency_id)`.
     */
    protected function assertRecipientIsNotAgentInAgency(Agency $agency, ?string $phone): void
    {
        $account = $phone !== null ? $this->invitations->recipientAccount(null, $phone) : null;
        $existing = $account === null ? null : AgentProfile::query()
            ->where('agency_id', $agency->id)
            ->where('user_id', $account->id)
            ->first();

        if ($existing !== null) {
            throw new HttpException(
                409,
                __('team.invite.errors.already_member', ['profile_id' => $existing->id]),
            );
        }
    }

    protected function cleanString(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
