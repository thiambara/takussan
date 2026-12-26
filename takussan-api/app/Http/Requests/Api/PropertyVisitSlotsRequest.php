<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Rules\JourIso;

/**
 * TCK-3855 — les créneaux d'une journée pour le demandeur d'une visite : le lecteur est celui du report
 * (`PropertyVisitPolicy::reschedule`), la fenêtre celle de la route publique (aujourd'hui à 60 jours).
 */
class PropertyVisitSlotsRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('reschedule', $this->route('visit')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'date' => ['required', 'date_format:Y-m-d', new JourIso, 'after_or_equal:today', 'before_or_equal:+60 days'],
        ];
    }
}
