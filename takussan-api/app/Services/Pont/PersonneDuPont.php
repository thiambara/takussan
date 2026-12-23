<?php

namespace App\Services\Pont;

use App\Models\MessageRelay;
use App\Models\User;
use App\Services\Property\PrimaryPropertyContact;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * TCK-3171 (ADR-0132, amendement du 2026-12-23, § 1) — ce que le pont sait d'une PERSONNE, et non d'un numéro.
 *
 * **À quel numéro lui écrire** ({@see self::numero()}) : celui de l'invitation qu'elle a acceptée, ou celui de son
 * dernier message reçu s'il est plus récent. Jamais d'office son numéro principal. Seul un numéro que son compte porte
 * ENCORE (principal ou second) compte : un numéro remplacé n'est plus le sien, et le neuf n'hérite de rien. Passé
 * l'effacement des numéros (90 jours), l'accord que le canal a gardé dit encore lequel a accepté ; sans lui, `null` : la
 * personne est à inviter.
 *
 * **Son opposition** ({@see self::oppositions()}) : un STOP reçu d'un de ses numéros vaut pour tous, jusqu'à un START ou
 * un nouvel accord. Il se lit sur les relais rattachés à son compte ({@see MessageRelay::PURPOSE_STOP}) : le retrait du
 * numéro qui l'a envoyé, ou l'effacement des numéros, ne le lève pas.
 *
 * **Coupée** ({@see self::coupee()}, TCK-3173, § 2 du même amendement) : un compte bloqué ne passe par le pont dans aucun
 * sens jusqu'à son rétablissement.
 */
final class PersonneDuPont
{
    public function __construct(private readonly RelaisSortant $relais) {}

    /** Bloqué ou supprimé : rien n'entre de lui, rien ne part vers lui. STOP et START restent lus ({@see PontEntrant}). */
    public static function coupee(User $personne): bool
    {
        return ! PrimaryPropertyContact::joignable($personne);
    }

    public function numero(User $personne): ?string
    {
        return $this->numeros([$personne])[(int) $personne->id];
    }

    /**
     * {@see self::numero()} pour plusieurs personnes, en une requête (plus la lecture de l'accord du canal pour celles
     * dont les numéros ont été effacés).
     *
     * @param  iterable<User>  $personnes
     * @return array<int, ?string> compte => numéro
     */
    public function numeros(iterable $personnes): array
    {
        $portes = self::portes($personnes);
        if ($portes === []) {
            return [];
        }
        $traces = MessageRelay::query()
            ->whereIn('user_id', array_keys($portes))
            ->where(fn ($q) => $q
                ->where('direction', MessageRelay::DIRECTION_IN)
                ->orWhere(fn ($w) => $w->where('purpose', MessageRelay::PURPOSE_INVITATION)->where('status', MessageRelay::STATUS_ACCEPTE)))
            ->groupBy('user_id', 'phone')
            // `updated_at` d'une invitation acceptée date l'accord (TCK-3097).
            ->selectRaw('user_id, phone, max(CASE WHEN direction = ? THEN COALESCE(sent_at, created_at) ELSE updated_at END) AS quand, max(id) AS dernier', [MessageRelay::DIRECTION_IN])
            ->toBase()->get()->groupBy('user_id');

        $numeros = [];
        foreach ($portes as $id => $siens) {
            $lignes = $traces->get($id, collect());
            $connu = $lignes->filter(fn (object $l) => in_array($l->phone, $siens, true))
                ->sort(fn (object $a, object $b) => [$b->quand, $b->dernier] <=> [$a->quand, $a->dernier])
                ->first();
            $numeros[$id] = $connu?->phone
                ?? ($lignes->contains(fn (object $l) => $l->phone === null) ? $this->accordeSurUnCanal($id, $siens) : null);
        }

        return $numeros;
    }

    /** @param  list<string>  $siens */
    private function accordeSurUnCanal(int $compte, array $siens): ?string
    {
        foreach ($this->relais->canaux() as $canal) {
            foreach ($siens as $numero) {
                if ($canal->compteAccordePour($numero) === $compte) {
                    return $numero;
                }
            }
        }

        return null;
    }

    public function oppose(User $personne): bool
    {
        return $this->oppositions([$personne])[(int) $personne->id] !== null;
    }

    /**
     * La date du STOP en vigueur de chaque personne, ou `null`. Deux lectures de `message_relays` en une, puis l'état de
     * leurs numéros sur chaque canal (un STOP reçu avant que le numéro ne soit rattaché à un compte).
     *
     * @param  iterable<User>  $personnes
     * @return array<int, ?CarbonInterface> compte => date
     */
    public function oppositions(iterable $personnes): array
    {
        $portes = self::portes($personnes);
        if ($portes === []) {
            return [];
        }
        $mots = MessageRelay::query()
            ->whereIn('user_id', array_keys($portes))
            ->where(fn ($q) => $q
                ->whereIn('purpose', [MessageRelay::PURPOSE_STOP, MessageRelay::PURPOSE_START])
                ->orWhere(fn ($w) => $w->where('purpose', MessageRelay::PURPOSE_INVITATION)->where('status', MessageRelay::STATUS_ACCEPTE)))
            ->groupBy('user_id', 'purpose')
            // L'ordre de RÉCEPTION, celui que suit l'accord du canal.
            ->selectRaw('user_id, purpose, max(CASE WHEN purpose = ? THEN updated_at ELSE created_at END) AS quand, max(id) AS dernier', [MessageRelay::PURPOSE_INVITATION])
            ->toBase()->get()->groupBy('user_id');

        $tous = array_values(array_unique(array_merge(...array_values($portes))));
        $parCanal = $tous === [] ? [] : array_map(fn (CanalDuPont $c) => $c->etatsDesNumeros($tous), $this->relais->canaux());

        $oppositions = [];
        foreach ($portes as $id => $siens) {
            $lignes = $mots->get($id, collect());
            $rang = fn (object $l): array => [$l->quand, $l->dernier];
            $stop = $lignes->firstWhere('purpose', MessageRelay::PURPOSE_STOP);
            $accord = $lignes->where('purpose', '!=', MessageRelay::PURPOSE_STOP)->sort(fn (object $a, object $b) => $rang($b) <=> $rang($a))->first();
            $oppositions[$id] = $stop !== null && ($accord === null || $rang($stop) > $rang($accord)) ? Carbon::parse($stop->quand) : null;
            if ($oppositions[$id] !== null) {
                continue;
            }
            foreach ($parCanal as $etats) {
                foreach ($siens as $numero) {
                    $etat = $etats[$numero] ?? null;
                    if ($etat?->accord === EtatDAccord::Oppose
                        && ($accord === null || $etat->oppositionLe === null || $etat->oppositionLe->greaterThan(Carbon::parse($accord->quand)))) {
                        $oppositions[$id] ??= $etat->oppositionLe ?? now();
                    }
                }
            }
        }

        return $oppositions;
    }

    /**
     * Les numéros que chaque compte porte aujourd'hui, le principal d'abord, en E.164.
     *
     * @param  iterable<User>  $personnes
     * @return array<int, list<string>>
     */
    private static function portes(iterable $personnes): array
    {
        $portes = [];
        foreach ($personnes as $personne) {
            $portes[(int) $personne->id] = array_values(array_unique(array_filter([
                InvitationsDuPont::normaliser((string) $personne->phone),
                InvitationsDuPont::normaliser((string) $personne->secondary_phone),
            ])));
        }

        return $portes;
    }
}
