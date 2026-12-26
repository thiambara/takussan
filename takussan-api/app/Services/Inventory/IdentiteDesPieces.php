<?php

namespace App\Services\Inventory;

use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use Illuminate\Support\Str;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * TCK-3812 (P330.02, ADR-0153 § 1) — l'identité d'une pièce et d'un élément d'un état des lieux : un `id` posé dans
 * `rooms`, que la photo garde (`room_id`, `element_id`). Le nom n'était pas une identité : renommée, une pièce
 * perdait ses photos au PDF signé, et ses états d'entrée à la sortie.
 *
 * Ce qui a été écrit AVANT n'a que des noms. Son identifiant se DÉDUIT du nom ({@see completer()}) : la même
 * fonction, sur la pièce, sur la photo et sur l'entrée reprise, rend le même. Lire ne l'écrit donc jamais ; il
 * n'entre dans `rooms` qu'à l'enregistrement ou à la soumission d'un BROUILLON, parce que `rooms` est couvert par
 * les deux empreintes d'un état des lieux signé.
 */
final class IdentiteDesPieces
{
    /** La forme admise d'un identifiant envoyé par le client (un UUID, ou celui déduit d'un nom). */
    public const FORME = 'regex:/^[A-Za-z0-9-]{8,64}$/';

    /**
     * Les pièces, chacune et chaque élément avec son identifiant : le sien, sinon celui déduit de son nom.
     *
     * @param  array<int, mixed>|null  $rooms
     * @return array<int, mixed>
     */
    public static function completer(?array $rooms): array
    {
        $rooms ??= [];
        $vues = [];
        foreach ($rooms as $r => $room) {
            if (! is_array($room)) {
                continue;
            }
            $nom = (string) ($room['name'] ?? '');
            $rang = $vues[$nom] = ($vues[$nom] ?? 0) + 1;
            $room = ['id' => self::id($room) ?? self::deduit('p', $nom, $rang), ...array_diff_key($room, ['id' => 0])];
            $vus = [];
            foreach (is_array($room['elements'] ?? null) ? $room['elements'] : [] as $e => $element) {
                if (! is_array($element)) {
                    continue;
                }
                $libelle = (string) ($element['label'] ?? '');
                $n = $vus[$libelle] = ($vus[$libelle] ?? 0) + 1;
                $room['elements'][$e] = [
                    'id' => self::id($element) ?? self::deduit('e', $nom."\0".$rang."\0".$libelle, $n),
                    ...array_diff_key($element, ['id' => 0]),
                ];
            }
            $rooms[$r] = $room;
        }

        return $rooms;
    }

    /**
     * Les pièces à écrire : l'identifiant reçu, sinon celui de la pièce connue du même nom que personne d'autre ne
     * porte (un client d'avant n'en envoie pas), sinon un neuf. De même pour les éléments, dans leur pièce.
     *
     * @param  array<int, mixed>  $rooms
     * @param  array<int, mixed>|null  $connues
     * @return array<int, mixed>
     */
    public static function poser(array $rooms, ?array $connues): array
    {
        $connues = self::completer($connues);

        $rooms = self::identifier($rooms, $connues, 'name');
        foreach ($rooms as $r => $room) {
            if (is_array($room) && is_array($room['elements'] ?? null)) {
                $connue = self::parId($connues, $room['id']);
                $rooms[$r]['elements'] = self::identifier($room['elements'], is_array($connue['elements'] ?? null) ? $connue['elements'] : [], 'label');
            }
        }

        return $rooms;
    }

    /**
     * La pièce (ou l'élément) d'une liste complétée qui porte cet identifiant, à défaut ce nom.
     *
     * @param  array<int, mixed>  $lignes
     * @return array<string, mixed>|null
     */
    public static function trouver(array $lignes, ?string $id, ?string $nom, string $cle = 'name'): ?array
    {
        $parId = self::parId($lignes, $id);
        if ($parId !== null || $nom === null) {
            return $parId;
        }
        foreach ($lignes as $ligne) {
            if (is_array($ligne) && ($ligne[$cle] ?? null) === $nom) {
                return $ligne;
            }
        }

        return null;
    }

    /**
     * La pièce et l'élément d'une photo. Une photo qui porte un identifiant ne se rapproche que par lui : une pièce
     * neuve qui reprend le nom d'une pièce retirée n'hérite pas de ses photos. Le nom ne sert qu'aux photos d'avant.
     *
     * @param  array<int, mixed>  $rooms  complétées ({@see completer()})
     * @return array{0: array<string, mixed>|null, 1: array<string, mixed>|null}
     */
    public static function deLaPhoto(array $rooms, Media $photo): array
    {
        $nom = self::texte($photo->getCustomProperty('room_name'));
        $id = self::texte($photo->getCustomProperty('room_id'));
        $room = $id !== null
            ? self::parId($rooms, $id)
            : self::trouver($rooms, $nom === null ? null : self::deduit('p', $nom, 1), $nom);

        $libelle = self::texte($photo->getCustomProperty('element_label'));
        $elementId = self::texte($photo->getCustomProperty('element_id'));
        $elements = is_array($room['elements'] ?? null) ? $room['elements'] : [];
        $element = $elementId !== null
            ? self::parId($elements, $elementId)
            : ($libelle === null ? null : self::trouver($elements, self::deduit('e', $nom."\0".'1'."\0".$libelle, 1), $libelle, 'label'));

        return [$room, $element];
    }

    /**
     * Un état des lieux sorti du brouillon avant les identifiants : son document reste celui d'avant, photos par nom
     * de pièce, tant que personne n'a décidé pour lui (`inventories:count-orphan-photos` les compte).
     */
    public static function figeSansIdentifiant(Inventory $inventory): bool
    {
        if ($inventory->status === InventoryStatus::Draft) {
            return false;
        }
        foreach ($inventory->rooms ?? [] as $room) {
            if (is_array($room) && self::id($room) !== null) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  array<int, mixed>  $lignes
     * @param  array<int, mixed>  $connues  complétées
     * @return array<int, mixed>
     */
    private static function identifier(array $lignes, array $connues, string $cle): array
    {
        $pris = array_filter(array_map(fn ($l): ?string => is_array($l) ? self::id($l) : null, $lignes));
        foreach ($lignes as $i => $ligne) {
            if (! is_array($ligne)) {
                continue;
            }
            $id = self::id($ligne);
            if ($id === null) {
                $libres = array_filter($connues, fn ($c): bool => is_array($c) && ! in_array(self::id($c), $pris, true));
                $id = self::trouver($libres, null, self::texte($ligne[$cle] ?? null), $cle)['id'] ?? (string) Str::uuid();
                $pris[] = $id;
            }
            $lignes[$i] = ['id' => $id, ...array_diff_key($ligne, ['id' => 0])];
        }

        return $lignes;
    }

    /**
     * @param  array<int, mixed>  $lignes
     * @return array<string, mixed>|null
     */
    private static function parId(array $lignes, ?string $id): ?array
    {
        foreach ($id === null ? [] : $lignes as $ligne) {
            if (is_array($ligne) && self::id($ligne) === $id) {
                return $ligne;
            }
        }

        return null;
    }

    /** @param  array<mixed>  $ligne */
    private static function id(array $ligne): ?string
    {
        return self::texte($ligne['id'] ?? null);
    }

    private static function texte(mixed $valeur): ?string
    {
        return is_string($valeur) && $valeur !== '' ? $valeur : null;
    }

    private static function deduit(string $genre, string $nom, int $rang): string
    {
        return $genre.'-'.substr(hash('sha256', $rang."\0".$nom), 0, 24);
    }
}
