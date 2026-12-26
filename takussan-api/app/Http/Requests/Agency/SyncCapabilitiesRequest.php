<?php

namespace App\Http\Requests\Agency;

use App\Http\Requests\BaseFormRequest;
use App\Models\AgencyRole;
use App\Models\Enums\Capability;
use Illuminate\Validation\Rule;

/**
 * TCK-279 — les capacités d'un rôle, sous deux formes : `capabilities` les remplace en bloc (AC6) ;
 * `add_capabilities` et `remove_capabilities` (P330.07, ADR-0153) disent le geste, et ce qu'un autre a changé reste.
 *
 * `capabilities` est un tableau **présent et éventuellement vide** : vider
 * un rôle est une opération légitime, et `required` la refuserait.
 * Toute valeur hors de l'enum `Capability` → 422 (spec §53 : le catalogue
 * est code-defined, aucune FK ne le garde en base).
 */
class SyncCapabilitiesRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        $role = $this->route('role');

        return $role instanceof AgencyRole
            && $this->user()?->can('syncCapabilities', $role) === true;
    }

    public function parGestes(): bool
    {
        return $this->has('add_capabilities') || $this->has('remove_capabilities');
    }

    /**
     * @return array<string,mixed>
     */
    public function rules(): array
    {
        $accordable = [
            'string',
            Rule::enum(Capability::class),
            // `Rule::enum` seul accepte TOUT cas du catalogue, y compris
            // les deux réservées plateforme — ce par quoi un agency_admin
            // se les accordait à lui-même (cf. `Capability::platformReserved()`).
            Rule::notIn(array_map(
                static fn (Capability $c): string => $c->value,
                Capability::platformReserved(),
            )),
        ];

        return [
            // TCK-2488 — au plus une fois chaque cas du catalogue : la borne vient de l'enum.
            'capabilities' => $this->parGestes() ? ['missing'] : ['present', 'array', 'max:'.count(Capability::cases())],
            'capabilities.*' => $accordable,
            'add_capabilities' => ['sometimes', 'array', 'max:'.count(Capability::cases())],
            'add_capabilities.*' => $accordable,
            'remove_capabilities' => ['sometimes', 'array', 'max:'.count(Capability::cases())],
            // Ajoutée et retirée à la fois : l'ordre déciderait d'un droit.
            'remove_capabilities.*' => ['string', Rule::enum(Capability::class), Rule::notIn(array_filter((array) $this->input('add_capabilities'), is_string(...)))],
        ];
    }

    /**
     * @return array<string,string>
     */
    public function messages(): array
    {
        return [
            'capabilities.*.not_in' => __('agencies.validation.capability_platform_reserved'),
            'add_capabilities.*.not_in' => __('agencies.validation.capability_platform_reserved'),
        ];
    }
}
