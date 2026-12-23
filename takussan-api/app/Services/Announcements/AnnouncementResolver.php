<?php

namespace App\Services\Announcements;

use App\Models\Announcement;
use App\Models\AnnouncementDismissal;
use App\Models\Enums\AnnouncementSeverity;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

class AnnouncementResolver
{
    public function __construct(private readonly AnnouncementAudienceScope $audience) {}

    /**
     * @return Collection<int, Announcement>
     */
    public function activeFor(User $user): Collection
    {
        return Announcement::query()
            ->currentlyVisible()
            ->whereDoesntHave('dismissals', fn (Builder $query) => $query->where('user_id', $user->id))
            ->tap(fn (Builder $query) => $this->orderBySeverity($query))
            ->orderBy('starts_at')
            ->get()
            ->filter(fn (Announcement $announcement) => $this->matches($announcement, $user))
            ->values();
    }

    /**
     * TCK-1126 (P98.02) — de la plus grave à la moins grave, dans l'ordre des cas de
     * {@see AnnouncementSeverity}. `orderByDesc('severity')` triait la chaîne : `critical` sortait
     * la dernière, et le bandeau, qui ne rend que la première annonce, la cachait.
     */
    private function orderBySeverity(Builder $query): void
    {
        $cas = AnnouncementSeverity::cases();
        $sql = 'CASE severity '.implode(' ', array_fill(0, count($cas), 'WHEN ? THEN ?')).' ELSE -1 END DESC';
        $bindings = [];
        foreach ($cas as $rang => $severite) {
            array_push($bindings, $severite->value, $rang);
        }

        $query->orderByRaw($sql, $bindings);
    }

    public function dismiss(Announcement $announcement, User $user): ?AnnouncementDismissal
    {
        if ($announcement->severity === AnnouncementSeverity::Critical && $announcement->is_active) {
            return null;
        }

        return AnnouncementDismissal::query()->firstOrCreate(
            ['announcement_id' => $announcement->id, 'user_id' => $user->id],
            ['dismissed_at' => now()],
        );
    }

    /**
     * TCK-3054 (ADR-0005, amendement du 2026-12-03) — LA règle de ciblage d'une annonce :
     *
     * - le **public** = (rôles cochés) ∪ (critères `audiences` cochés) ; aucun des deux → tout le monde ;
     * - les **agences** cochées RESTREIGNENT ce public (rôle tenu dans l'agence ; bail, réservation ou
     *   visite sur un bien de l'agence pour un critère) ;
     * - la **part progressive** restreint le résultat : `bucket(annonce, compte) < %`, stable ;
     *   `null`, `0` et `100` valent tout le public choisi.
     *
     * Avant : un OU entre rôles, agences et part — une part ou une agence ÉLARGISSAIT le public.
     * Le public restreint est UNE portée SQL ({@see AnnouncementAudienceScope}) : le compte d'audience
     * la compte, ce prédicat la lit pour un compte. Jamais une seconde règle.
     */
    public function matches(Announcement $announcement, User $user): bool
    {
        $segment = $announcement->segment ?? [];
        if (! $this->segmentConnu($segment)) {
            return false;
        }
        if ($this->declaresNoRestriction($segment)) {
            return true;
        }

        $part = $this->restrictingPercentage($segment);
        if ($part !== null && $this->bucket((int) $announcement->id, (int) $user->id) >= $part) {
            return false;
        }

        return $this->audience->users($segment)->whereKey($user->getKey())->exists();
    }

    /**
     * TCK-3054 — le compte d'audience : LE prédicat de {@see self::matches()}, compté. La portée SQL
     * donne le public restreint par les agences ; la part se tire ensuite par `bucket()`, sur les
     * identifiants lus par paquets de 1 000. Aucune donnée personnelle ne sort : des nombres.
     *
     * Sans annonce enregistrée, la part ne peut pas se tirer (`bucket()` lit l'identifiant de
     * l'annonce) : le compte est alors `public × %`, arrondi, et `exact` le dit.
     *
     * @param  array<string,mixed>  $segment
     * @return array{count:int, public_count:int, exact:bool}
     */
    public function audienceCount(array $segment, ?int $announcementId = null): array
    {
        if (! $this->segmentConnu($segment)) {
            return ['count' => 0, 'public_count' => 0, 'exact' => true];
        }

        $public = $this->audience->users($segment);
        $total = (clone $public)->count();
        $part = $this->restrictingPercentage($segment);

        if ($part === null) {
            return ['count' => $total, 'public_count' => $total, 'exact' => true];
        }
        if ($announcementId === null) {
            return ['count' => (int) round($total * $part / 100), 'public_count' => $total, 'exact' => false];
        }

        $compte = 0;
        $public->select('users.id')->chunkById(1000, function ($comptes) use (&$compte, $announcementId, $part): void {
            foreach ($comptes as $user) {
                if ($this->bucket($announcementId, (int) $user->id) < $part) {
                    $compte++;
                }
            }
        }, 'users.id', 'id');

        return ['count' => $compte, 'public_count' => $total, 'exact' => true];
    }

    /**
     * TCK-3054 — la part progressive qui RESTREINT, ou `null` : `null`, `0` et `100` (et au-delà)
     * ne restreignent rien.
     *
     * @param  array<string,mixed>  $segment
     */
    public function restrictingPercentage(array $segment): ?int
    {
        $valeur = $segment['rollout_percentage'] ?? null;
        if ($valeur === null) {
            return null;
        }
        $part = (int) $valeur;

        return $part > 0 && $part < 100 ? $part : null;
    }

    /** Les clés que le ciblage sait juger ; une autre rend le segment fail-closed (TCK-366). */
    public const SEGMENT_KEYS = ['roles', 'agency_ids', 'audiences', 'rollout_percentage'];

    /** @param  array<string,mixed>  $segment */
    public function segmentConnu(array $segment): bool
    {
        return array_diff(array_keys($segment), self::SEGMENT_KEYS) === [];
    }

    /**
     * TCK-366 — un segment qui ne déclare AUCUNE restriction atteint tout le monde.
     *
     * Le test était `$segment === []`, et il ratait la forme que la console émet réellement :
     * `{"roles":[],"agency_ids":[]}`. Un tableau qui PORTE les clés du ciblage, vides, ne
     * restreint rien de plus qu'un tableau vide — c'est d'ailleurs ce que l'écran affirme, sa
     * cellule « Segment » rendant « Tous » exactement dans ce cas. Le résolveur disait l'inverse :
     * il tombait dans les trois branches de `matches()`, aucune ne matchait, et l'annonce
     * n'atteignait plus personne. Corriger la seule console aurait laissé la trappe ouverte pour
     * tout autre appelant — le corps est VALIDE au regard de `StoreAnnouncementRequest`
     * (`segment.roles` est `nullable|array`), donc rien ne le refuse à l'entrée.
     *
     * ⚠ Une clé INCONNUE n'est PAS traitée comme vide (`default => false`) : le résolveur reste
     * fail-closed. Diffuser à tout le monde un segment qu'on ne sait pas juger serait le défaut
     * symétrique, et le plus cher des deux.
     *
     * TCK-3054 — `audiences` s'y ajoute, et une part de 100 % ne restreint pas plus que 0 %.
     *
     * @param  array<string,mixed>  $segment
     */
    public function declaresNoRestriction(array $segment): bool
    {
        foreach ($segment as $cle => $valeur) {
            $vide = match ($cle) {
                'roles', 'agency_ids', 'audiences' => ! is_array($valeur) || $valeur === [],
                'rollout_percentage' => $this->restrictingPercentage($segment) === null,
                default => false,
            };

            if (! $vide) {
                return false;
            }
        }

        return true;
    }

    public function bucket(int $announcementId, int $userId): int
    {
        return (int) (hexdec(substr(hash('xxh3', "{$announcementId}:{$userId}"), 0, 8)) % 100);
    }
}
