<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Models\MaintenanceRequest;
use App\Rules\DansLHorizonDuPassage;
use App\Rules\InstantIso;
use App\Support\InstantRecu;
use Carbon\CarbonInterface;

/**
 * TCK-2680 — `POST /api/maintenance-requests/{id}/accept {scheduled_at?}` : le prestataire assigné
 * accepte, et peut proposer son passage dans le même geste.
 *
 * L'autorisation court ICI, avant la validation (TCK-305) : délégation à `respondToAssignment`, la
 * politique qu'invoquait le contrôleur. Un tiers qui poste une date passée prend 403, pas 422.
 *
 * `scheduled_at` est facultatif et nullable : absent ou nul, l'acceptation est celle d'avant (aucune
 * heure touchée). Présent, il doit désigner un instant à venir.
 */
class AcceptMaintenanceRequestRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('respondToAssignment', $this->route('maintenanceRequest')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            // TCK-2715 — et pas au-delà d'un an, jugé sur l'instant converti.
            'scheduled_at' => ['sometimes', 'nullable', 'date', new InstantIso, 'after:now', new DansLHorizonDuPassage],
            // TCK-4052 — le passage que l'écran montrait, comme sur la page du lien (TCK-4044) ; nul, il n'en montrait aucun.
            'expected_scheduled_at' => ['sometimes', 'nullable', 'date', new InstantIso],
        ];
    }

    /**
     * Le créneau proposé. Une heure sans décalage se lit à l'heure de Dakar
     * (`MaintenanceRequest::SCHEDULED_TIMEZONE`, UTC+0) ; une heure qui porte son décalage est
     * l'instant qu'elle désigne — `MaintenanceRequest::scheduledInstant()`, la conversion du `PATCH`
     * (TCK-2700).
     */
    public function scheduledAt(): ?CarbonInterface
    {
        $value = $this->validated('scheduled_at');
        if ($value === null) {
            return null;
        }

        return MaintenanceRequest::scheduledInstant((string) $value);
    }

    /** Le passage lu avant d'accepter ; `false` si l'appelant ne le dit pas (rien à comparer). */
    public function expectedScheduledAt(): CarbonInterface|false|null
    {
        $lu = $this->validated();

        return array_key_exists('expected_scheduled_at', $lu) ? InstantRecu::ouNul($lu['expected_scheduled_at']) : false;
    }
}
