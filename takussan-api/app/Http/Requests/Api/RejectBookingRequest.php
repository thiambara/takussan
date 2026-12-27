<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\BookingRejectionReason;
use Illuminate\Validation\Rule;

/**
 * TCK-305 — extrait de BookingController::reject(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class RejectBookingRequest extends BaseFormRequest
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
        // TCK-587 — `validate` : `bookings.validate` pour le personnel (`BookingPolicy`).
        return $this->user()?->can('validate', $this->route('booking')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'reason' => ['nullable', 'string'],
            // TCK-2874 (ADR-0110 § 7) — le motif CODÉ (une pastille de la feuille de décision) et la
            // précision du personnel, transmis tels quels au client dans `booking.rejected`.
            // TCK-4091 (P391.04) — un refus porte un motif : le code, ou à défaut des mots.
            'reason_code' => ['required_without_all:reason,message', 'nullable', Rule::enum(BookingRejectionReason::class)],
            'message' => ['sometimes', 'nullable', 'string', 'max:500'],
        ];
    }
}
