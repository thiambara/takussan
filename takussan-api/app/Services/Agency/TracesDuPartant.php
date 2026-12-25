<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\DocumentShareLink;
use App\Models\Invitation;
use App\Models\User;
use App\Services\Documents\AuteurDuDocument;
use App\Services\Invitation\InvitationService;
use App\Services\Model\DocumentShareLinkService;
use App\Support\Security\DroitsSousSuspension;
use Illuminate\Database\Eloquent\Collection;

/**
 * P275.06 (TCK-3339) — ce qu'un membre écarté laisse d'OUVERT vers l'extérieur, à part de son portefeuille
 * ({@see AgentPortfolio}) : rien de tout cela ne se transmet, ni n'empêche son retrait.
 *
 * Ses invitations d'équipe se reprennent au nom de celui qui retire, ou se révoquent. Sans choix, elles restent
 * bloquées ({@see Invitation::estSuspendue()}), et « Relancer » les reprend encore plus tard.
 *
 * P275.07 (TCK-3341 ; ADR-0099, amendement du 2026-12-23, § 4) — ses liens de partage sur les pièces de l'agence
 * restent ouverts, comme décidé (TCK-3227) : ils se comptent, et se révoquent si l'administrateur le demande.
 */
class TracesDuPartant
{
    public const REPRENDRE = 'take_over';

    public const REVOQUER = 'revoke';

    public function __construct(
        private readonly InvitationService $invitations,
        private readonly DocumentShareLinkService $shareLinks,
    ) {}

    /** @return array{open_invitations: int, can_take_over_invitations: bool, can_revoke_invitations: bool, open_share_links: int} */
    public function inventaire(Agency $agency, User $member, User $actor): array
    {
        $ouvertes = $this->invitationsOuvertes($agency, $member);

        return [
            'open_invitations' => $ouvertes->count(),
            ...app(DroitsSousSuspension::class)->rendus($actor, $agency, [
                'can_take_over_invitations' => $ouvertes->isNotEmpty() && ! $actor->is($member)
                    && $ouvertes->every(fn (Invitation $i) => $this->invitations->peutReprendre($actor, $i)),
                'can_revoke_invitations' => $ouvertes->isNotEmpty() && ! $actor->is($member)
                    && $ouvertes->every(fn (Invitation $i) => $actor->can('revoke', $i)),
            ]),
            'open_share_links' => $this->liensOuverts($agency, $member)->count(),
        ];
    }

    /**
     * À appeler dans la transaction du retrait : un droit manquant annule les deux.
     *
     * @param  ?string  $choix  {@see self::REPRENDRE}, {@see self::REVOQUER}, ou nul : rien n'est touché
     * @param  bool  $revoquerLesLiens  porté par `team.remove`, comme le retrait : ces liens sont à l'agence
     * @return array{invitations_taken_over: int, invitations_revoked: int, share_links_revoked: int}
     */
    public function solder(Agency $agency, User $member, User $actor, ?string $choix, bool $revoquerLesLiens): array
    {
        $bilan = ['invitations_taken_over' => 0, 'invitations_revoked' => 0, 'share_links_revoked' => 0];

        foreach ($revoquerLesLiens ? $this->liensOuverts($agency, $member) : [] as $lien) {
            $this->shareLinks->revoke($lien);
            $bilan['share_links_revoked']++;

            activity('AgentHandover')
                ->causedBy($actor)
                ->performedOn($lien)
                ->withProperties(['agency_id' => $agency->id, 'member_id' => $member->id, 'document_id' => $lien->document_id])
                ->event('share_link_revoked')
                ->log('share_link_revoked');
        }

        foreach ($choix !== null ? $this->invitationsOuvertes($agency, $member) : [] as $invitation) {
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

    /**
     * Les liens que `GET /api/share/{token}` ouvrirait encore, sur les pièces dont le porteur est à l'agence.
     *
     * @return Collection<int, DocumentShareLink>
     */
    private function liensOuverts(Agency $agency, User $member): Collection
    {
        return DocumentShareLink::query()->ouvert()
            ->where('created_by_id', $member->id)
            ->with('document.documentable')
            ->orderBy('id')
            ->get()
            ->filter(fn (DocumentShareLink $lien) => $lien->document?->documentable !== null
                && AuteurDuDocument::agenceDu($lien->document) === (int) $agency->id)
            ->values();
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
