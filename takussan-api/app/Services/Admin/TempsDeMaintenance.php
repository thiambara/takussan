<?php

namespace App\Services\Admin;

use App\Models\MaintenanceWindow;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * TCK-3482 (P294.02, ADR-0147) — ce qu'une fenêtre de maintenance doit aux personnes à qui elle refuse un geste. LE seul
 * endroit où ce temps se calcule :
 *  · {@see self::fenetreOuverte()} : une tâche qui pénalise, relance, efface ou fait expirer ne passe pas ;
 *  · {@see self::echeanceRendue()} : une échéance tombée pendant une fenêtre est repoussée de la durée de celle-ci.
 *
 * Une fenêtre compte si elle refuse des écritures : `read_only` ou `down`, jamais `banner`. Elle finit à `ends_at`, ou à
 * `cancelled_at` si elle a été levée plus tôt ; annulée avant son début, elle n'a pas eu lieu.
 */
class TempsDeMaintenance
{
    private const MODES = ['read_only', 'down'];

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
     * Les fenêtres commencées à `$now` et finies après `$instant`, dans l'ordre.
     *
     * @return Collection<int, array{CarbonInterface, CarbonInterface}>
     */
    private function fenetresDepuis(CarbonInterface $instant, CarbonInterface $now): Collection
    {
        return MaintenanceWindow::query()
            ->whereIn('mode', self::MODES)
            ->where('starts_at', '<=', $now)
            ->where('ends_at', '>', $instant)
            ->orderBy('starts_at')
            ->orderBy('id')
            ->get(['id', 'starts_at', 'ends_at', 'cancelled_at'])
            ->map(fn (MaintenanceWindow $f): array => [
                $f->starts_at,
                $f->cancelled_at !== null && $f->cancelled_at < $f->ends_at ? $f->cancelled_at : $f->ends_at,
            ])
            ->filter(fn (array $f): bool => $f[0] < $f[1])
            ->values();
    }
}
