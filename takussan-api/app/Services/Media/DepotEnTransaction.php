<?php

namespace App\Services\Media;

use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Throwable;

/**
 * TCK-3264 (P272.10) — le dépôt d'un fichier sur le disque PUBLIC : la ligne et son fichier, ou rien.
 *
 * La médiathèque enregistre la ligne, écrit l'original, puis produit la conversion synchrone. La
 * transaction retire la ligne quand l'une de ces écritures lève ; elle ne retire pas l'original déjà
 * écrit. Sur le disque privé, `radar:purge` balaie un tel fichier (`RadarOrphanFiles`) ; sur le disque
 * public rien ne le fait, et il resterait lisible par son URL. Il s'efface donc ici, avant l'annulation.
 */
final class DepotEnTransaction
{
    /**
     * @param  Closure(string $uuid): Media  $deposer  pose l'`uuid` reçu par `withProperties(['uuid' => $uuid])` :
     *                                                 une exception de la médiathèque ne rend pas le média
     */
    public static function ranger(Closure $deposer): Media
    {
        $uuid = (string) Str::uuid();

        return DB::transaction(function () use ($deposer, $uuid): Media {
            try {
                return $deposer($uuid);
            } catch (Throwable $e) {
                // L'effacement peut échouer à son tour (même disque en panne) : il se rapporte, et
                // l'erreur d'origine sort.
                rescue(fn () => Media::query()->where('uuid', $uuid)->first()?->delete());

                throw $e;
            }
        });
    }
}
