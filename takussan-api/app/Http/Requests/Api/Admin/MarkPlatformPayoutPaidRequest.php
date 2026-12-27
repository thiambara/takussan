<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Rules\InstantIso;
use App\Support\InstantRecu;
use Illuminate\Support\Carbon;

class MarkPlatformPayoutPaidRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            // TCK-4095 (P395.01) — un virement fait ne se date pas dans l'avenir ; aucune borne basse (ADR-0158, point 7).
            'processed_at' => ['required', 'date', new InstantIso, 'before_or_equal:now'],
            // TCK-594 (ADR-0039 §4) — l'argent parti se prouve : la référence du virement.
            'payment_reference' => ['required', 'string', 'max:255'],
            'metadata' => ['nullable', 'array'],
            'metadata.bank_ref' => ['nullable', 'string', 'max:255'],
            'metadata.batch_id' => ['nullable', 'string', 'max:255'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['processed_at.before_or_equal' => __('validation.rules.fait_futur')];
    }

    /**
     * TCK-2743 — la date du virement, l'instant qu'elle désigne ({@see InstantRecu}) : un `Carbon::parse()`
     * gardait le décalage reçu, et le cast `datetime` en écrivait l'heure murale.
     */
    public function processedAt(): Carbon
    {
        return Carbon::instance(InstantRecu::utc($this->validated('processed_at')));
    }
}
