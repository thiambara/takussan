<?php

namespace App\Services\Messaging;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationType;
use App\Models\Enums\ParticipantRole;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * P252.03 (TCK-3100, décision du porteur du 2026-12-23) — un groupe rattaché à une agence garde un
 * administrateur quand le membre qui l'administrait seul en est retiré ou suspendu.
 *
 *  - RETIRÉ : le rôle passe au plus ancien membre actif de l'agence présent dans le groupe, à défaut au
 *    bailleur, à défaut au plus ancien participant actif ; et « X a quitté le groupe » est écrit ;
 *  - SUSPENDU : le rôle passe de même, mais seulement à un collègue ; sans collègue, rien ne change (il
 *    retrouve son groupe à la réactivation).
 *
 * « Administrer » exige de lire le fil ({@see ConversationAccess::branchesAllow()}, P252.02) : un
 * co-administrateur suspendu ne compte pas, et n'hérite pas.
 */
class RelaisDAdministrateur
{
    public function __construct(
        private readonly ConversationAccess $access,
        private readonly SystemMessageFactory $systemMessages,
    ) {}

    /**
     * Verrouille les groupes de l'agence où `$membre` est participant actif, par identifiant croissant. À
     * appeler AVANT tout verrou sur sa ligne `users` : un envoi prend la conversation puis son auteur (clés
     * étrangères de `messages`), et l'ordre inverse les interbloquerait.
     */
    public function verrouillerLesGroupes(User $membre, int $agencyId): void
    {
        Conversation::query()
            ->whereKey($this->groupesDe($membre, $agencyId))
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id');
    }

    /** Le membre retiré quitte le groupe : le rôle est relayé s'il l'administrait seul, et l'avis de départ écrit. */
    public function quitter(Conversation $groupe, User $membre, int $agencyId): void
    {
        DB::transaction(function () use ($groupe, $membre, $agencyId): void {
            $participants = $this->participantsSousVerrou($groupe);
            $sortant = $participants->firstWhere('user_id', $membre->id);
            if ($sortant === null) {
                return;
            }

            $autres = $participants->reject(fn (ConversationParticipant $p) => $p->is($sortant));
            if ($this->administraitSeul($sortant, $autres, $groupe)) {
                $heritier = $this->collegue($autres, $groupe, $agencyId)
                    ?? $this->bailleur($autres, $groupe)
                    ?? $this->eligibles($autres, $groupe)->first();
                $heritier?->forceFill(['role' => ParticipantRole::Admin->value])->save();
            }

            $sortant->forceFill(['left_at' => now()])->save();
            $this->systemMessages->participantRemoved($groupe, $membre, $membre);
        });
    }

    /** Le membre vient d'être suspendu : ses groupes de l'agence qu'il ne lit plus passent à un collègue. */
    public function suspendre(User $membre, int $agencyId): void
    {
        $suspendu = $membre->fresh();
        if ($suspendu === null) {
            return;
        }

        DB::transaction(function () use ($suspendu, $agencyId): void {
            $groupes = Conversation::query()->whereKey($this->groupesDe($suspendu, $agencyId))->orderBy('id')->get();
            foreach ($groupes as $groupe) {
                $participants = $this->participantsSousVerrou($groupe);
                $sortant = $participants->firstWhere('user_id', $suspendu->id);
                // Il lit encore ce fil (partie au bail, profil actif restant) : il peut toujours l'administrer.
                if ($sortant === null || $this->access->branchesAllow($suspendu, $groupe)) {
                    continue;
                }

                $autres = $participants->reject(fn (ConversationParticipant $p) => $p->is($sortant));
                $collegue = $this->administraitSeul($sortant, $autres, $groupe) ? $this->collegue($autres, $groupe, $agencyId) : null;
                if ($collegue !== null) {
                    $collegue->forceFill(['role' => ParticipantRole::Admin->value])->save();
                    $sortant->forceFill(['role' => ParticipantRole::Member->value])->save();
                }
            }
        });
    }

    /** @return list<int> */
    private function groupesDe(User $membre, int $agencyId): array
    {
        return Conversation::query()
            ->where('type', ConversationType::Group->value)
            ->where(fn ($q) => $q
                ->whereIn('lease_id', Lease::withTrashed()->where('agency_id', $agencyId)->select('id'))
                ->orWhereIn('property_id', Property::withTrashed()->where('agency_id', $agencyId)->select('id')))
            ->whereIn('id', ConversationParticipant::query()->where('user_id', $membre->id)->whereNull('left_at')->select('conversation_id'))
            ->pluck('id')
            ->all();
    }

    /**
     * Les participants actifs, du plus ancien au plus récent, lus sous le verrou de la conversation (celui de
     * {@see GroupConversationService}).
     *
     * @return Collection<int, ConversationParticipant>
     */
    private function participantsSousVerrou(Conversation $groupe): Collection
    {
        Conversation::query()->whereKey($groupe->getKey())->lockForUpdate()->firstOrFail();

        return ConversationParticipant::query()
            ->where('conversation_id', $groupe->getKey())
            ->whereNull('left_at')
            ->with('user')
            ->orderByRaw('joined_at ASC NULLS FIRST')
            ->orderBy('id')
            ->get();
    }

    /** @param  Collection<int, ConversationParticipant>  $autres */
    private function administraitSeul(ConversationParticipant $sortant, Collection $autres, Conversation $groupe): bool
    {
        return $sortant->role === ParticipantRole::Admin
            && ! $this->eligibles($autres, $groupe)->contains(fn (ConversationParticipant $p) => $p->role === ParticipantRole::Admin);
    }

    /**
     * Ceux qui peuvent administrer : compte joignable, et fil lisible.
     *
     * @param  Collection<int, ConversationParticipant>  $participants
     * @return Collection<int, ConversationParticipant>
     */
    private function eligibles(Collection $participants, Conversation $groupe): Collection
    {
        return $participants->filter(fn (ConversationParticipant $p) => $p->user !== null
            && PrimaryPropertyContact::joignable($p->user)
            && $this->access->branchesAllow($p->user, $groupe));
    }

    /** @param  Collection<int, ConversationParticipant>  $participants */
    private function collegue(Collection $participants, Conversation $groupe, int $agencyId): ?ConversationParticipant
    {
        return $this->eligibles($participants, $groupe)
            ->first(fn (ConversationParticipant $p) => PersonnelDeLAgence::estPersonnel($p->user, $agencyId));
    }

    /** @param  Collection<int, ConversationParticipant>  $participants */
    private function bailleur(Collection $participants, Conversation $groupe): ?ConversationParticipant
    {
        $bail = $groupe->lease()->withTrashed()->first();
        $bien = $groupe->property()->withTrashed()->first();

        return $this->eligibles($participants, $groupe)
            ->first(fn (ConversationParticipant $p) => BailleurDuBien::est($p->user, $bail?->landlord_id, $bail?->agency_id, $bail)
                || BailleurDuBien::est($p->user, $bien?->user_id, $bien?->agency_id, $bien));
    }
}
