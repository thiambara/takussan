<?php

namespace App\Http\Requests;

use App\Models\Enums\InventoryCondition;
use App\Models\Enums\InventoryElementState;
use App\Models\Enums\InventoryType;
use App\Models\Inventory;
use App\Services\Inventory\IdentiteDesPieces;
use Illuminate\Validation\Rule;

/**
 * Validates edition of a draft inventory. Any subset of fields may be provided;
 * `rooms` schema follows InventoryStoreRequest (see InventoryElementState enum).
 *
 * `general_condition` and `rooms` are `filled`, not `nullable`: both columns are NOT NULL
 * without default, so a null cannot clear them and must be a 422 (TCK-980). `notes` keeps
 * its nullable clear.
 *
 * TCK-3864 (P330.01, ADR-0153 § 1) — les pièces s'écrivent sous l'une de deux formes : `touched_rooms` et
 * `removed_room_ids`, la différence, seule à ne pas effacer ce qu'un autre vient d'écrire ; ou `rooms`, toute la liste.
 */
class InventoryUpdateRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    public function rules(): array
    {
        return [
            'general_condition' => ['filled', Rule::enum(InventoryCondition::class)],
            'rooms' => ['filled', 'array', 'min:1', 'max:'.InventoryStoreRequest::MAX_ROOMS],
            ...$this->reglesDUnePiece('rooms'),
            'touched_rooms' => ['filled', 'prohibits:rooms', 'array', 'min:1', 'max:'.InventoryStoreRequest::MAX_ROOMS],
            ...$this->reglesDUnePiece('touched_rooms'),
            // La pièce touchée se désigne : sans identifiant, son nom la confondrait avec une autre.
            'touched_rooms.*.id' => ['required', 'string', IdentiteDesPieces::FORME, 'distinct'],
            // Sans règle d'existence : un autre a pu la retirer déjà, et le retrait ne change alors rien.
            'removed_room_ids' => ['filled', 'prohibits:rooms', 'array', 'min:1', 'max:'.InventoryStoreRequest::MAX_ROOMS],
            'removed_room_ids.*' => ['string', IdentiteDesPieces::FORME, 'distinct', Rule::notIn($this->identifiantsTouches())],
            'notes' => ['nullable', 'string', 'max:'.InventoryStoreRequest::MAX_NOTES],
        ];
    }

    /**
     * Une pièce, la même sous les deux formes.
     *
     * @return array<string, list<mixed>>
     */
    private function reglesDUnePiece(string $liste): array
    {
        $interditeALEntree = fn () => Rule::prohibitedIf(fn (): bool => ! $this->isExit());

        return [
            // TCK-3812 — l'identifiant de la pièce, gardé d'une écriture à l'autre ; absent, le serveur le pose.
            "{$liste}.*.id" => ['nullable', 'string', IdentiteDesPieces::FORME, 'distinct'],
            "{$liste}.*.name" => ["required_with:{$liste}", 'string', 'max:255'],
            "{$liste}.*.condition" => ["required_with:{$liste}", Rule::enum(InventoryCondition::class)],
            // TCK-2647 — la pièce cochée « terminée » par l'agent, à la pièce par écran ; rendue telle quelle.
            "{$liste}.*.completed" => ['nullable', 'boolean'],
            "{$liste}.*.notes" => ['nullable', 'string', 'max:'.InventoryStoreRequest::MAX_NOTES],
            "{$liste}.*.elements" => ['nullable', 'array', 'max:'.InventoryStoreRequest::MAX_ELEMENTS_PER_ROOM],
            "{$liste}.*.elements.*.id" => ['nullable', 'string', IdentiteDesPieces::FORME, 'distinct'],
            "{$liste}.*.elements.*.label" => ["required_with:{$liste}.*.elements", 'string', 'max:255'],
            // TCK-2647 — un élément peut attendre son état (`null`) tant que l'état des lieux est un
            // brouillon : la création n'en fait que des brouillons, la mise à jour n'en touche pas
            // d'autre (`InventoryService::update()`, 422 `inventory.not_draft`). La soumission à
            // signature le refuse (`InventoryService::submit()`, 422 `inventory.unqualified_elements`).
            "{$liste}.*.elements.*.state" => ['nullable', Rule::enum(InventoryElementState::class)],
            "{$liste}.*.elements.*.notes" => ['nullable', 'string', 'max:'.InventoryStoreRequest::MAX_ELEMENT_NOTES],
            // TCK-2646 — la retenue proposée, sur une sortie seulement ; `entry_state` n'a pas de
            // règle : retiré par la validation, reposé par le serveur.
            "{$liste}.*.elements.*.retention_amount" => ['nullable', $interditeALEntree(), 'numeric', 'min:0', 'max:'.InventoryStoreRequest::MAX_RETENTION],
            "{$liste}.*.elements.*.retention_reason" => ['nullable', $interditeALEntree(), 'string', 'max:'.InventoryStoreRequest::MAX_ELEMENT_NOTES],
        ];
    }

    /** @return list<string> */
    private function identifiantsTouches(): array
    {
        $touchees = $this->input('touched_rooms');

        return array_values(array_filter(array_map(
            static fn (mixed $piece): mixed => is_array($piece) ? ($piece['id'] ?? null) : null,
            is_array($touchees) ? $touchees : [],
        ), is_string(...)));
    }

    private function isExit(): bool
    {
        $inventory = $this->route('inventory');

        return $inventory instanceof Inventory && $inventory->type === InventoryType::MoveOut;
    }
}
