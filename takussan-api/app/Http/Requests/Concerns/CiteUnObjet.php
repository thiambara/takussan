<?php

namespace App\Http\Requests\Concerns;

use App\Services\Lecture\ClientCite;

/**
 * TCK-3697 (P309.04) — la visite ou la candidature d'où naît le geste, facultative. Sans `exists` : un objet absent ne se
 * distingue pas d'un objet que l'appelant ne lit pas ({@see ClientCite::dansLaSuiteDe()}).
 */
trait CiteUnObjet
{
    /** @return array<string, list<string>> */
    protected static function reglesDeLObjetCite(): array
    {
        return array_fill_keys(ClientCite::CHAMPS, ['sometimes', 'nullable', 'integer']);
    }
}
