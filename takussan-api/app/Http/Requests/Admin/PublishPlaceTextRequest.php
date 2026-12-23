<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3027 (ADR-0141 § 5) — publier le texte d'un lieu, c'est le SIGNER : `updated_at` nomme la version que le
 * relecteur a lue. Si le texte a changé depuis (un autre onglet, un autre opérateur, un brouillon redemandé), la
 * publication est refusée (409 `place_text.changed`) : on ne signe pas un texte qu'on n'a pas vu.
 */
class PublishPlaceTextRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['updated_at' => ['required', 'string', 'max:40']];
    }
}
