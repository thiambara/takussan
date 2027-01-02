<?php

namespace App\Models\Enums;

/** ADR-0176 (TCK-4103) — ce que le locataire doit pour le mois de son entrée. */
enum EntryMonthBilling: string
{
    /** Les jours habités, du jour d'entrée à la fin du mois. */
    case Prorated = 'prorated';

    /** Le mois entier. */
    case Full = 'full';

    /** Rien : les loyers commencent le mois suivant. */
    case Free = 'free';

    public function label(): string
    {
        return match ($this) {
            self::Prorated => 'Jours habités seulement',
            self::Full => 'Mois entier',
            self::Free => 'Offert, loyers dus à partir du mois suivant',
        };
    }
}
