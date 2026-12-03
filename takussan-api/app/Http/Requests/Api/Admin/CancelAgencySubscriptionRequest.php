<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3080 (audit 09, chantier F) — `POST /api/admin/agencies/{agency}/subscription/cancel` : clore l'abonnement
 * d'une agence est MOTIVÉ. Le motif (5 à 500 caractères) est journalisé dans `super_admin_subscription_cancelled`.
 * La route est au `super_admin` par le refus par défaut de la console (aucun geste déclaré).
 */
class CancelAgencySubscriptionRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ];
    }
}
