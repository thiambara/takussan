<?php

namespace App\Services\Admin;

use App\Models\MaintenanceWindow;
use App\Support\MemoDeLecture;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * TCK-3482 (P294.02, ADR-0147) — ce qu'une fenêtre de maintenance doit aux personnes à qui elle refuse un geste. LE seul
 * endroit où ce temps se calcule :
 *  · {@see self::fenetreOuverte()} : une tâche qui pénalise, relance, efface ou fait expirer ne passe pas ;
 *  · {@see self::echeanceRendue()} : une échéance tombée pendant une fenêtre est repoussée de la durée de celle-ci ;
 *  · {@see self::whereEchue()}, {@see self::whereAVenir()} : la même règle, sur une colonne ;
 *  · {@see self::graceProlongee()} : un délai de grâce gagne un jour quand une fenêtre en a couvert le dernier soir.
 *
 * Une fenêtre compte si elle refuse des écritures : `read_only` ou `down`, jamais `banner`. Elle finit à `ends_at`, ou à
 * `cancelled_at` si elle a été levée plus tôt ; annulée avant son début, elle n'a pas eu lieu.
 */
class TempsDeMaintenance
{
    private const MODES = ['read_only', 'down'];

    /** Le soir d'un jour : ses six dernières heures. */
    private const SOIR_HEURES = 6;

    public function fenetreOuverte(?CarbonInterface $now = null): bool
    {
        $now ??= now();

        return MaintenanceWindow::query()
            ->whereIn('mode', self::MODES)
            ->whereNull('cancelled_at')
            ->where('starts_at', '<=', $now)
            ->where('ends_at', '>', $now)
            ->exists();
    }

    /**
     * L'échéance, repoussée de la durée de chaque fenêtre où elle est tombée. Une fenêtre encore ouverte compte jusqu'à
     * sa fin prévue. Le résultat est hors de toute fenêtre commencée : recalculé sur lui-même, il ne bouge plus. Une
     * échéance à venir est rendue telle quelle, sans requête.
     */
    public function echeanceRendue(CarbonInterface $echeance, ?CarbonInterface $now = null): CarbonInterface
    {
        $now ??= now();
        if ($echeance > $now) {
            return $echeance;
        }

        foreach ($this->fenetresDepuis($echeance, $now) as [$debut, $fin]) {
            if ($debut <= $echeance && $echeance < $fin) {
                $echeance = $echeance->copy()->addSeconds((int) $debut->diffInSeconds($fin, true));
            }
        }

        return $echeance;
    }

    /**
     * TCK-3524 (P294.06) — les lignes dont l'échéance, repoussée comme par {@see self::echeanceRendue()}, est passée.
     * L'échéance est `$colonne`, plus `$heures`.
     */
    public function whereEchue(Builder $query, string $colonne, int $heures = 0): Builder
    {
        return $query
            ->where($colonne, '<=', now()->subHours($heures))
            ->whereNot(fn (Builder $q) => $this->parmiLesProlonges($q, $colonne, $heures));
    }

    /** Le contraire de {@see self::whereEchue()} : les lignes dont l'échéance repoussée est à venir. Une échéance nulle n'en est pas. */
    public function whereAVenir(Builder $query, string $colonne): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->where($colonne, '>', now())
            ->orWhere(fn (Builder $p) => $this->parmiLesProlonges($p, $colonne)));
    }

    /** Une condition par intervalle de {@see self::instantsProlonges()} ; aucune, d'ordinaire : le groupe vide disparaît de la requête. */
    private function parmiLesProlonges(Builder $query, string $colonne, int $heures = 0): void
    {
        foreach ($this->instantsProlonges() as [$debut, $fin]) {
            $query->orWhere(fn (Builder $q) => $q
                ->where($colonne, '>=', $debut->copy()->subHours($heures))
                ->where($colonne, '<', $fin->copy()->subHours($heures)));
        }
    }

    /**
     * Les instants passés que {@see self::echeanceRendue()} porte au-delà de maintenant, en intervalles [début, fin[ à la
     * seconde. Lus à rebours : ce qui tient encore après une fenêtre, c'est ce qui y tombe et que sa durée porte assez
     * loin, et ce qu'elle ne touche pas.
     *
     * @return list<array{Carbon, Carbon}>
     */
    private function instantsProlonges(): array
    {
        $suivant = now()->getTimestamp() + 1;
        $tiennent = [[$suivant, PHP_INT_MAX]];
        foreach ($this->fenetresDepuis(Carbon::createFromTimestamp(0), now())->reverse() as [$debut, $fin]) {
            [$a, $b] = [$debut->getTimestamp(), $fin->getTimestamp()];
            $avant = [];
            foreach ($tiennent as [$de, $vers]) {
                array_push(
                    $avant,
                    [$de, min($vers, $a)],
                    [max($de, $b), $vers],
                    [max($de, $b) - ($b - $a), min($vers, $b + $b - $a) - ($b - $a)],
                );
            }
            $tiennent = array_filter($avant, fn (array $i): bool => $i[0] < $i[1]);
        }

        $passes = array_filter($tiennent, fn (array $i): bool => $i[0] < $suivant);

        return array_values(array_map(
            fn (array $i): array => [Carbon::createFromTimestamp($i[0]), Carbon::createFromTimestamp(min($i[1], $suivant))],
            $passes,
        ));
    }

    /**
     * TCK-3488 (P294.05) — la fin d'un délai de grâce compté en jours (`$fin`, minuit), plus un jour par dernier soir qu'une
     * fenêtre a couvert, même en partie. Le jour gagné a son propre dernier soir : une fenêtre de deux soirs en rend deux.
     */
    public function graceProlongee(CarbonInterface $fin, ?CarbonInterface $now = null): CarbonInterface
    {
        $now ??= now();
        if ($fin > $now) {
            return $fin;
        }

        foreach ($this->fenetresDepuis($fin->copy()->subHours(self::SOIR_HEURES), $now) as [$debut, $finDeFenetre]) {
            while ($debut < $fin && $finDeFenetre > $fin->copy()->subHours(self::SOIR_HEURES)) {
                $fin = $fin->copy()->addDay();
            }
        }

        return $fin;
    }

    /**
     * Les fenêtres commencées à `$now` et finies après `$instant`, dans l'ordre.
     *
     * @return Collection<int, array{CarbonInterface, CarbonInterface}>
     */
    private function fenetresDepuis(CarbonInterface $instant, CarbonInterface $now): Collection
    {
        // TCK-4104 — toutes les fenêtres (une poignée) une fois par requête de lecture : une liste de réservations les
        // relisait deux fois par ligne.
        return MemoDeLecture::retenir('fenetres-de-maintenance', fn (): Collection => MaintenanceWindow::query()
            ->whereIn('mode', self::MODES)
            ->orderBy('starts_at')
            ->orderBy('id')
            ->get(['id', 'starts_at', 'ends_at', 'cancelled_at']))
            ->filter(fn (MaintenanceWindow $f): bool => $f->starts_at <= $now && $f->ends_at > $instant)
            ->map(fn (MaintenanceWindow $f): array => [
                $f->starts_at,
                $f->cancelled_at !== null && $f->cancelled_at < $f->ends_at ? $f->cancelled_at : $f->ends_at,
            ])
            ->filter(fn (array $f): bool => $f[0] < $f[1])
            ->values();
    }
}
