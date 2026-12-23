<?php

namespace App\Console\Commands;

use App\Models\Announcement;
use Illuminate\Console\Command;

/**
 * TCK-3054 (ADR-0005, amendement du 2026-12-03) — EN LECTURE : les annonces dont le public change
 * avec la règle de ciblage. Avant, rôles, agences et part progressive se combinaient en OU ; ils se
 * combinent désormais en restriction. Seul un segment qui en pose AU MOINS DEUX change de public.
 * N'écrit rien.
 */
class AnnouncementsCombinedSegments extends Command
{
    protected $signature = 'announcements:segments-combines';

    protected $description = 'Liste (sans rien écrire) les annonces dont le segment combine plusieurs critères (TCK-3054)';

    public function handle(): int
    {
        $lignes = [];
        Announcement::query()->orderBy('id')->each(function (Announcement $annonce) use (&$lignes): void {
            $segment = $annonce->segment ?? [];
            $poses = array_keys(array_filter([
                'roles' => is_array($segment['roles'] ?? null) && $segment['roles'] !== [],
                'agency_ids' => is_array($segment['agency_ids'] ?? null) && $segment['agency_ids'] !== [],
                // L'ANCIENNE règle : toute part > 0 entrait dans le OU — 100 % élargissait à tout le monde.
                'rollout_percentage' => (int) ($segment['rollout_percentage'] ?? 0) > 0,
            ]));
            if (count($poses) >= 2) {
                $lignes[] = [$annonce->id, (string) ($annonce->title['fr'] ?? ''), $annonce->state()?->value, implode(' + ', $poses)];
            }
        });

        $this->table(['id', 'titre', 'état', 'critères combinés'], $lignes);
        $this->info(count($lignes).' annonce(s) dont le public change.');

        return self::SUCCESS;
    }
}
