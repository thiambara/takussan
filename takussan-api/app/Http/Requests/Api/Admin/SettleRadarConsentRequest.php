<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\RadarReplyDecision;
use Illuminate\Validation\Rule;

/**
 * TCK-3191 (ADR-0143 amendé le 2026-12-23) — trancher une réponse reçue après l'issue de son message : `read` ou `stop`.
 * Le motif devient obligatoire pour lire « sans suite » une réponse que l'IA a classée en refus : c'est
 * `RadarConsentWorkflow::settleReply()` qui le juge.
 */
class SettleRadarConsentRequest extends BaseFormRequest
{
    /** Gardée par `super-admin` + `platform-can:platform.radar.operate` sur la route. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'decision' => ['required', Rule::enum(RadarReplyDecision::class)],
            'reason' => ['nullable', 'string', 'max:2000'],
        ];
    }

    public function decision(): RadarReplyDecision
    {
        return RadarReplyDecision::from((string) $this->validated('decision'));
    }

    public function reason(): ?string
    {
        $reason = $this->validated('reason');

        return is_string($reason) ? $reason : null;
    }
}
