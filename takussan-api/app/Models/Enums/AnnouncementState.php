<?php

namespace App\Models\Enums;

use App\Models\Announcement;

/**
 * TCK-3054 — l'état d'une annonce, DÉRIVÉ au serveur par {@see Announcement::state()},
 * une seule fonction. Aucune colonne ne le porte.
 */
enum AnnouncementState: string
{
    /** `is_active` faux, jamais arrêtée : un brouillon. */
    case Draft = 'draft';

    /** Publiée, `starts_at` à venir. */
    case Scheduled = 'scheduled';

    /** Publiée, dans sa fenêtre. */
    case Live = 'live';

    /** Publiée, `ends_at` passé. */
    case Ended = 'ended';

    /** Arrêtée par un super-admin (`stopped_at`), qu'on peut relancer. */
    case Stopped = 'stopped';
}
