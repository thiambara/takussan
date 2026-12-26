<?php

namespace App\Services\Inventory;

use App\Exceptions\ApiError;
use App\Models\Inventory;
use App\Services\Media\PrivateMediaAccess;
use Illuminate\Support\Facades\Storage;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Throwable;

/**
 * TCK-3553 (P289.02, ADR-0098, amendement du 2026-12-24 § 1) — les photos de pièces, lues TOUTES, à la soumission et
 * avant chaque signature, et depuis P339.04 avant l'envoi de son code. Une photo perdue ne se découvrait qu'à la seconde signature : 500 à chaque essai, le code
 * SMS déjà consommé, et l'état des lieux signé d'un seul côté pour toujours.
 *
 *  - une photo absente (ou vide) : 422 `inventory.photo_missing`, qui nomme les pièces (`params.rooms`) ;
 *  - un disque qui ne répond pas : 503 `inventory.photos_unavailable` — ce n'est pas une absence.
 */
final class PhotosDeLEtatDesLieux
{
    public function __construct(private readonly PrivateMediaAccess $fichiers) {}

    /**
     * Le nom de la pièce et le SHA-256 des octets de chaque photo, triées par id : ce que l'empreinte figée couvre
     * (TCK-596). Lève si une seule ne se lit pas. TCK-3812 — `room_id` quand la photo en porte un : c'est lui, et non
     * le nom, qui la rattache à sa pièce ; une photo d'avant garde la forme, donc l'empreinte, d'avant.
     *
     * @return list<array{room_name: mixed, room_id?: string, sha256: string}>
     */
    public function empreintes(Inventory $inventory): array
    {
        $empreintes = [];
        $manquantes = [];
        $rooms = IdentiteDesPieces::completer($inventory->rooms);
        foreach ($inventory->getMedia('room_photos')->sortBy('id') as $photo) {
            $piece = $photo->getCustomProperty('room_name');
            $octets = $this->octets($photo);
            if ($octets === null) {
                // Le nom d'aujourd'hui : c'est lui que l'agent cherche à l'écran.
                $manquantes[] = (string) (IdentiteDesPieces::deLaPhoto($rooms, $photo)[0]['name'] ?? $piece);

                continue;
            }
            $id = $photo->getCustomProperty('room_id');
            $empreintes[] = ['room_name' => $piece, ...($id === null ? [] : ['room_id' => $id]), 'sha256' => hash('sha256', $octets)];
        }
        abort_code_if($manquantes !== [], 422, 'inventory.photo_missing', ['rooms' => array_values(array_unique($manquantes))]);

        return $empreintes;
    }

    /**
     * P339.04 (TCK-4011) — les mêmes refus que {@see self::empreintes()}, sans nommer la pièce : avant sa preuve, le porteur
     * d'un lien n'apprend pas ce que l'état des lieux contient.
     */
    public function exigerSansNommerLaPiece(Inventory $inventory): void
    {
        try {
            $this->empreintes($inventory);
        } catch (ApiError $e) {
            throw $e->errorCode === 'inventory.photo_missing'
                ? (new ApiError($e->getStatusCode(), $e->errorCode))->avecLeTexte('inventory.photo_missing_unnamed')
                : $e;
        }
    }

    /** Les octets de la photo, `null` si elle n'est plus sur le disque (ou vide), 503 si le disque ne répond pas. */
    private function octets(Media $photo): ?string
    {
        try {
            // Par le disque (ADR-0029, jamais `getPath()`). R2 lève sur un objet absent, `local` rend `null`.
            $octets = Storage::disk($photo->disk)->get($photo->getPathRelativeToRoot());
        } catch (Throwable $e) {
            report($e);
            $octets = null;
        }
        if ($octets === null) {
            abort_code_if(rescue(fn () => $this->fichiers->fichierPresent($photo), true, false), 503, 'inventory.photos_unavailable');
        }

        return $octets === '' ? null : $octets;
    }
}
