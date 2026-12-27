<?php

namespace App\Services\Admin;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Invitation\AgentInvitationService;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Membership\ChangementDeRole;
use App\Support\AgencyKindGuard;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3738 (P318.06 ; ADR-0048, amendement du 2026-12-25, point 6) — la console donne un administrateur à une agence
 * ACTIVE qui n'en a plus aucun de joignable : fermée puis rouverte, ou dont le seul administrateur est bloqué.
 *
 *  · un membre de l'agence change de rôle, par la règle de tous les changements de rôle ({@see ChangementDeRole}) ;
 *  · une personne du dehors est INVITÉE : un compte ne rejoint une équipe qu'en acceptant (ADR-0031).
 *
 * `primary_admin_id` n'est jamais écrit : aucun geste ne transmet ce titre (ADR-0048, amendement du 2026-10-25).
 */
class NominationDAdministrateur
{
    public const NOMME = 'named';

    public const INVITE = 'invited';

    public function __construct(
        private readonly ChangementDeRole $roles,
        private readonly AgentInvitationService $invitations,
    ) {}

    /** L'agence n'a plus d'administrateur qui puisse ouvrir une session. */
    public static function attendue(Agency $agence): bool
    {
        return AdminsDeLAgence::destinataires((int) $agence->id)->isEmpty();
    }

    public function membre(Agency $agence, User $membre, User $operateur, string $motif): void
    {
        DB::transaction(function () use ($agence, $membre, $operateur, $motif): void {
            // Deux nominations ensemble : la seconde lit l'administrateur que la première vient de poser.
            $agence = Agency::query()->whereKey($agence->getKey())->lock('for no key update')->firstOrFail();
            $this->exigerAttendue($agence);
            abort_code_unless($this->estMembre($membre, (int) $agence->id), 422, 'agency_member.not_in_agency');

            $this->roles->appliquer($operateur, $agence, $membre, 'agency_admin');
            $this->journaliser($agence, $operateur, $motif, ['outcome' => self::NOMME, 'user_id' => $membre->id]);
        });
    }

    /** @param  array{email: string, first_name: string, last_name: string}  $personne */
    public function dehors(Agency $agence, array $personne, User $operateur, string $motif): void
    {
        $this->exigerAttendue($agence);
        $invitation = $this->invitations->invite($agence, $operateur, $personne + ['role' => 'agency_admin']);
        $this->journaliser($agence, $operateur, $motif, ['outcome' => self::INVITE, 'invitation_id' => $invitation->id]);
    }

    private function exigerAttendue(Agency $agence): void
    {
        abort_code_unless($agence->status === AgencyStatus::Active, 422, 'agency.not_active');
        abort_code_unless(self::attendue($agence), 422, 'agency.has_administrator');
        AgencyKindGuard::ensureCanFormTeam($agence);
    }

    private function estMembre(User $compte, int $agence): bool
    {
        return $compte->hasProfileAt($agence, AgentProfile::class)
            || $compte->hasProfileAt($agence, OwnerProfile::class)
            || $compte->hasProfileAt($agence, AgencyAdminProfile::class);
    }

    /** @param  array<string, mixed>  $issue */
    private function journaliser(Agency $agence, User $operateur, string $motif, array $issue): void
    {
        activity('Agency')
            ->performedOn($agence)
            ->causedBy($operateur)
            ->withProperties($issue + ['reason' => $motif])
            ->event('super_admin_agency_admin_named')
            ->log('super_admin_agency_admin_named');
    }
}
