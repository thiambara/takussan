<?php

namespace App\Console\Commands;

use App\Services\Media\PrivateMediaAccess;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Console\Command;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Throwable;

/**
 * TCK-3274 (P272.09) — nomme les lignes `media` dont le fichier original n'est pas sur son disque.
 *
 * `media:cleanup` part du modèle porteur et `RadarOrphanFiles` des dossiers : aucun ne voit une ligne
 * sans fichier, qui rend 500 à l'ouverture. Lecture seule, lancée à la main : effacer ou réparer une
 * telle ligne se décide à part.
 *
 * Une ligne se nomme par son identifiant, son porteur, sa collection et son disque. Ni nom de fichier,
 * ni adresse : ce sont des données de la personne. Un disque qui ne répond pas ne prouve aucune
 * absence : ces lignes se comptent à part, et la commande sort alors en échec.
 */
class MediaListMissingFiles extends Command
{
    protected $signature = 'media:list-missing-files';

    protected $description = 'List media rows whose original file is missing from its disk (read-only).';

    public function handle(PrivateMediaAccess $access): int
    {
        $checked = $missing = $unreadable = 0;
        /** @var array<string, true> $signaled une erreur par disque suffit */
        $signaled = [];

        Media::query()->chunkById(200, function ($chunk) use ($access, &$checked, &$missing, &$unreadable, &$signaled): void {
            foreach ($chunk as $media) {
                /** @var Media $media */
                $checked++;
                try {
                    $present = $access->fichierPresent($media);
                } catch (Throwable $e) {
                    $unreadable++;
                    if (! isset($signaled[$media->disk])) {
                        $signaled[$media->disk] = true;
                        $this->warn("disk [{$media->disk}] cannot be read: ".json_encode(SafeExceptionContext::of($e)));
                    }

                    continue;
                }

                if (! $present) {
                    $missing++;
                    $this->line("#{$media->getKey()} {$media->model_type}#{$media->model_id} {$media->collection_name} [{$media->disk}]");
                }
            }
        });

        $this->info("media:list-missing-files: {$checked} checked, {$missing} missing, {$unreadable} unreadable.");

        return $unreadable > 0 ? self::FAILURE : self::SUCCESS;
    }
}
