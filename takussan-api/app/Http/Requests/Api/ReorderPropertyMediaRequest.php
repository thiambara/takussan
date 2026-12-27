<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-305 — extrait de PropertyMediaController::reorder(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class ReorderPropertyMediaRequest extends BaseFormRequest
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
        return $this->user()?->can('update', $this->route('property')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            // TCK-3822 (P330.09) — le geste : la photo déplacée et sa nouvelle place, à partir de 1.
            'media_id' => ['required_with:position', 'integer'],
            'position' => ['required_with:media_id', 'integer', 'min:1'],
            // L'ordre entier reste admis, jamais avec le geste.
            // TCK-2488 — borne technique : aucun plafond de photos par bien (lots de 20, 6 au plus dans le jeu de démo).
            'order' => ['required_without_all:media_id,position', 'prohibits:media_id,position', 'array', 'max:1000'],
            'order.*' => ['integer'],
        ];
    }
}
