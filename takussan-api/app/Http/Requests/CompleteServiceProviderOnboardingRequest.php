<?php

namespace App\Http\Requests;

/**
 * TCK-305 — extrait de ServiceProviderOnboardingController::complete(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class CompleteServiceProviderOnboardingRequest extends BaseFormRequest
{
    /**
     * L'autorisation NE migre PAS ici : elle appartient au contrôleur puis aux policies
     * (principes non négociables 1 et 2, et TCK-306). `BaseFormRequest` refuse par défaut —
     * *fail-closed* — donc sans cette surcharge l'endpoint rendrait 403 pour tout le monde.
     */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'sp_profile_id' => ['required', 'integer'],
            // P305.08 — l'intervention affichée ; le service vérifie qu'une invitation acceptée de ce profil la porte.
            'maintenance_request_id' => ['nullable', 'integer', 'min:1'],
            'phone_otp' => ['nullable', 'array'],
            'phone_otp.code' => ['nullable', 'string', 'size:6'],
        ];
    }
}
