<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Rules\TelephoneJoignable;
use Illuminate\Validation\Rule;

/**
 * TCK-633 (lot C) — les contacts sur place d'un bien. Autorisation calquée sur la mise à jour du bien
 * (`PropertyPolicy::update`), jugée avant la validation (TCK-305).
 *
 * P330.03 (ADR-0153) — deux formes : `contacts` remplace la liste (l'assistant, qui vient de créer le bien) ;
 * `touched_contacts` et `removed_contact_ids` portent la seule différence, sur un bien que d'autres modifient aussi.
 */
class ReplacePropertyContactsRequest extends BaseFormRequest
{
    public const MAX_CONTACTS = 3;

    public function authorize(): bool
    {
        return $this->user()?->can('update', $this->route('property')) === true;
    }

    public function parDifference(): bool
    {
        return $this->has('touched_contacts') || $this->has('removed_contact_ids');
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $numero = ['string', 'max:30', 'regex:/^\+[1-9]\d{6,14}$/', new TelephoneJoignable];

        return [
            'contacts' => $this->parDifference() ? ['missing'] : ['present', 'array', 'max:'.self::MAX_CONTACTS],
            'contacts.*.label' => ['nullable', 'string', 'max:60'],
            'contacts.*.phone' => ['required', ...$numero],
            'contacts.*.has_whatsapp' => ['sometimes', 'boolean'],

            // Sans `id`, un contact neuf. Avec, les seuls champs changés : un numéro absent n'est pas réécrit.
            'touched_contacts' => ['sometimes', 'array', 'max:'.self::MAX_CONTACTS],
            // Sans règle d'existence : le contact a pu être retiré depuis la lecture.
            'touched_contacts.*.id' => ['sometimes', 'integer', Rule::notIn(array_filter((array) $this->input('removed_contact_ids'), is_scalar(...)))],
            'touched_contacts.*.label' => ['nullable', 'string', 'max:60'],
            'touched_contacts.*.phone' => ['required_without:touched_contacts.*.id', 'filled', ...$numero],
            'touched_contacts.*.has_whatsapp' => ['sometimes', 'boolean'],
            'removed_contact_ids' => ['sometimes', 'array', 'max:'.self::MAX_CONTACTS],
            'removed_contact_ids.*' => ['integer'],
        ];
    }

    public function messages(): array
    {
        return [
            'contacts.*.phone.regex' => __('validation.rules.phone_e164'),
            'touched_contacts.*.phone.regex' => __('validation.rules.phone_e164'),
            'touched_contacts.*.phone.required_without' => __('validation.required', ['attribute' => __('validation.attributes.phone')]),
        ];
    }
}
