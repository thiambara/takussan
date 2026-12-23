<?php

namespace App\Jobs\Places;

use App\Services\Seo\IndexNow;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * TCK-3027 (ADR-0141 § 4, § 5) — signale à IndexNow que la page d'un lieu a changé de texte (publié,
 * dépublié, repassé en brouillon, ou déplacé par une fusion de quartiers). Les gardes « production seulement » sont dans {@see IndexNow} ;
 * un refus d'IndexNow ne lève pas (il est journalisé par le service), le job ne se rejoue donc pas.
 *
 * Le chemin est SANS langue (`/places/dakar/mermoz`) : `IndexNow::notifierChemins()` le décline sous
 * `/fr`, `/en` et `/wo` — une page de lieu garde ses trois langues (ADR-0141 § 5), `/wo` montrant le
 * texte français. Mis en file après la validation de la transaction (`afterCommit`).
 */
class NotifierLaPageDuLieu implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly string $chemin)
    {
        $this->afterCommit();
    }

    public function handle(IndexNow $indexNow): void
    {
        $indexNow->notifierChemins([$this->chemin]);
    }
}
