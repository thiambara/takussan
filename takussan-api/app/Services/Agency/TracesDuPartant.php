<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\Invitation;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use Illuminate\Database\Eloquent\Collection;

/**
 * P275.06 (TCK-3339) — ce qu'un membre écarté laisse d'OUVERT vers l'extérieur, à part de son portefeuille
 * ({@see AgentPortfolio}) : rien de tout cela ne se transmet, ni n'empêche son retrait.
 *
 * Ses invitations d'équipe se reprennent au nom de celui qui retire, ou se révoquent. Sans choix, elles restent
 * bloquées ({@see Invitation::estSuspendue()}), et « Relancer » les reprend encore plus tard.
 */
class TracesDuPartant
{
    public const REPRENDRE = 'take_over';

    public const REVOQUER = 'revoke';

    public function __construct(private readonly InvitationService $invitations) {}

    /** @return array{open_invitations: int, can_take_over_invitations: bool, can_revoke_invitations: bool} */
    public function inventaire(Agency $agency, User $member, User $actor): array
    {
        $ouvertes = $this->invitationsOuvertes($agency, $member);

        return [
            'open_invitations' => $ouvertes->count(),
            'can_take_over_invitations' => $ouvertes->isNotEmpty() && ! $actor->is($member)
                && $ouvertes->every(fn (Invitation $i) => $this->invitations->peutReprendre($actor, $i)),
            'can_revoke_invitations' => $ouvertes->isNotEmpty() && ! $actor->is($member)
                && $ouvertes->every(fn (Invitation $i) => $actor->can('revoke', $i)),
        ];
    }

    /**
     * À appeler dans la transaction du retrait : un droit manquant annule les deux.
     *
     * @param  ?string  $choix  {@see self::REPRENDRE}, {@see self::REVOQUER}, ou nul : rien n'est touché
     * @return array{invitations_taken_over: int, invitations_revoked: int}
     */
    public function solder(Agency $agency, User $member, User $actor, ?string $choix): array
    {
        $bilan = ['invitations_taken_over' => 0, 'invitations_revoked' => 0];
        if ($choix === null) {
            return $bilan;
        }

        foreach ($this->invitationsOuvertes($agency, $member) as $invitation) {
            if ($choix === self::REPRENDRE) {
                abort_code_if($actor->is($member) || ! $this->invitations->peutReprendre($actor, $invitation), 403, 'http.forbidden');
                $this->invitations->reprendre($invitation, $actor);
                $bilan['invitations_taken_over']++;
            } else {
                abort_code_if($actor->cannot('revoke', $invitation), 403, 'http.forbidden');
                $this->invitations->revoke($invitation, $actor);
                $bilan['invitations_revoked']++;
            }
        }

        return $bilan;
    }

    /** @return Collection<int, Invitation> */
    private function invitationsOuvertes(Agency $agency, User $member): Collection
    {
        return Invitation::query()->pending()->dEquipe()
            ->where('agency_id', $agency->id)
            ->where('invited_by', $member->id)
            ->with('agency')
            ->orderBy('id')
            ->get();
    }
}
