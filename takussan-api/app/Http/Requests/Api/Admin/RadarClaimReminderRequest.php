<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Services\Radar\RadarClaimReminders;
use Illuminate\Validation\Rule;

/**
 * TCK-3063 (ADR-0143) — la relance de réclamation envoyée : seul le canal se choisit. Ni la langue ni le texte : ils sont
 * ceux du message d'accord, que le serveur recompose.
 */
class RadarClaimReminderRequest extends BaseFormRequest
{
    /** Gardée par `super-admin` + `platform-can:platform.radar.operate` sur la route. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['channel' => ['nullable', 'string', Rule::in([RadarClaimReminders::CHANNEL_MANUAL, RadarClaimReminders::CHANNEL_API])]];
    }

    public function channel(): string
    {
        return (string) ($this->validated('channel') ?? RadarClaimReminders::CHANNEL_MANUAL);
    }
}
