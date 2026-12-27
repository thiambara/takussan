<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Models\Inventory;
use App\Rules\PixelsAuPlus;
use App\Services\Inventory\IdentiteDesPieces;
use Illuminate\Validation\Rule;

/**
 * TCK-305 — extrait de InventoryController::uploadRoomPhotos(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class UploadRoomPhotosInventoryRequest extends BaseFormRequest
{
    /**
     * TCK-305 — l'autorisation court ICI, avant la validation.
     *
     * Le contrôleur autorisait avant de valider ; un FormRequest valide avant le corps du
     * contrôleur, ce qui rendait 422 là où l'API rendait 403 pour un appel à la fois non
     * autorisé et mal formé. `authorize()` rétablit l'ordre d'origine.
     *
     * **Simple DÉLÉGATION** : la règle vit dans sa policy, cette méthode ne fait que l'invoquer —
     * aucune règle d'autorisation n'a migré ici (AC4).
     */
    public function authorize(): bool
    {
        return $this->user()?->can('update', $this->route('inventory')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            // TCK-2330 (P222.02) — 20 au plus, la borne `max_file_uploads` de l'image (`docker/php.ini`) :
            // au-delà, PHP ignore un fichier sans erreur, et le lot passait amputé (comme TCK-673).
            'photos' => ['required', 'array', 'min:1', 'max:20'],
            // TCK-1423 (P143.02) — 20 Mpx au plus : chaque PDF décode la photo dans GD, qui cède sur
            // `memory_limit` dans l'image de l'API (GD embarquée, TCK-1812 ; voir `PixelsAuPlus`).
            'photos.*' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120', new PixelsAuPlus],
            // TCK-596 — une photo appartient à une PIÈCE de cet état des lieux, pas à une chaîne libre.
            // TCK-3812 — désignée par son identifiant, qu'un renommage ne change pas ; par son nom à défaut.
            'room_id' => ['nullable', 'string', Rule::in(array_column($this->pieces(), 'id'))],
            'room_name' => ['required_without:room_id', 'nullable', 'string', Rule::in(array_column($this->pieces(), 'name'))],
            // TCK-2646 — la photo d'un ÉLÉMENT de cette pièce, gardée en propriété du média.
            'element_id' => ['nullable', 'string', Rule::in(array_column($this->elements(), 'id'))],
            'element_label' => ['nullable', 'string', Rule::in(array_column($this->elements(), 'label'))],
        ];
    }

    /** @return list<array<string, mixed>> les éléments de la pièce visée */
    private function elements(): array
    {
        $id = $this->input('room_id');
        $nom = $this->input('room_name');
        $elements = [];
        foreach ($this->pieces() as $piece) {
            $visee = is_string($id) ? $piece['id'] === $id : is_string($nom) && $piece['name'] === $nom;
            if ($visee && is_array($piece['elements'] ?? null)) {
                array_push($elements, ...array_filter($piece['elements'], 'is_array'));
            }
        }

        return $elements;
    }

    /** @return list<array<string, mixed>> les pièces nommées de l'état des lieux, avec leur identifiant */
    private function pieces(): array
    {
        $inventory = $this->route('inventory');

        return array_values(array_filter(
            IdentiteDesPieces::completer($inventory instanceof Inventory ? $inventory->rooms : []),
            fn ($room): bool => is_array($room) && is_string($room['name'] ?? null) && $room['name'] !== '',
        ));
    }
}
