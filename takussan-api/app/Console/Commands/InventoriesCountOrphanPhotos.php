<?php

namespace App\Console\Commands;

use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Services\Inventory\IdentiteDesPieces;
use Illuminate\Console\Command;

/**
 * TCK-3812 (P330.02) — compte les états des lieux sortis du brouillon dont une photo n'a plus de pièce : jusqu'à ce
 * ticket, renommer ou retirer une pièce la faisait disparaître du PDF signé. Lecture seule, lancée à la main : que
 * faire d'un document déjà signé se décide à part.
 *
 * Un état des lieux se nomme par son identifiant et son statut ; ni nom de pièce, ni adresse, ni partie.
 */
class InventoriesCountOrphanPhotos extends Command
{
    protected $signature = 'inventories:count-orphan-photos';

    protected $description = 'Count submitted or signed inventories with a photo whose room is gone (read-only).';

    public function handle(): int
    {
        $checked = $touched = $photos = 0;

        Inventory::query()
            ->where('status', '!=', InventoryStatus::Draft->value)
            ->with('media')
            ->chunkById(200, function ($chunk) use (&$checked, &$touched, &$photos): void {
                foreach ($chunk as $inventory) {
                    /** @var Inventory $inventory */
                    $checked++;
                    $rooms = IdentiteDesPieces::completer($inventory->rooms);
                    $orphans = $inventory->media
                        ->where('collection_name', 'room_photos')
                        ->filter(fn ($photo): bool => IdentiteDesPieces::deLaPhoto($rooms, $photo)[0] === null)
                        ->count();
                    if ($orphans > 0) {
                        $touched++;
                        $photos += $orphans;
                        $this->line("#{$inventory->id} {$inventory->status->value}: {$orphans}");
                    }
                }
            });

        $this->info("inventories:count-orphan-photos: {$checked} checked, {$touched} with photos of a missing room ({$photos} photo".($photos === 1 ? '' : 's').').');

        return self::SUCCESS;
    }
}
