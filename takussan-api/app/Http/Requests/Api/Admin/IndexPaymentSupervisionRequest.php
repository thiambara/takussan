<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Rules\JourIso;
use App\Services\Admin\PaymentSupervisionService;
use Illuminate\Validation\Rule;

/**
 * TCK-602 — `GET /api/admin/payments` : `filter[status]=failed|late`, `filter[provider]`,
 * `filter[agency_id]`, et une période `filter[from]` / `filter[to]` (30 derniers jours par défaut).
 *
 * TCK-3042 — `filter[status]` en liste (`failed,late`), `filter[provider]=none` (« sans fournisseur »),
 * `filter[days]=7|30` (les bornes du résumé), `sort=-days_late|-amount|-event_at`.
 */
class IndexPaymentSupervisionRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'filter' => ['sometimes', 'array'],
            // TCK-3042 — un motif, ou une liste (`failed,late` : « tout ce qui est à suivre », sans les restitutions).
            // `bail` : un tableau (`filter[status][]=…`) s'arrête à `string` (422), la fermeture ne le convertit jamais (500).
            'filter.status' => ['bail', 'sometimes', 'nullable', 'string', 'max:60', function (string $attribute, mixed $value, \Closure $fail): void {
                $allowed = [PaymentSupervisionService::STATUS_FAILED, PaymentSupervisionService::STATUS_LATE, PaymentSupervisionService::STATUS_REFUND_DUE, PaymentSupervisionService::STATUS_DUPLICATE_REFUND];
                foreach (explode(',', (string) $value) as $status) {
                    if (! in_array(trim($status), $allowed, true)) {
                        $fail('validation.in')->translate();

                        return;
                    }
                }
            }],
            'filter.provider' => ['sometimes', 'nullable', 'string', 'max:60'],
            'filter.agency_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'filter.from' => ['sometimes', 'nullable', 'date', new JourIso],
            'filter.to' => ['sometimes', 'nullable', 'date', new JourIso, 'after_or_equal:filter.from'],
            // TCK-3042 — la fenêtre des chiffres-filtres (`now - N jours`, les bornes de `summary`), et le tri.
            'filter.days' => ['sometimes', 'nullable', 'integer', Rule::in(PaymentSupervisionService::SUMMARY_WINDOWS)],
            'sort' => ['sometimes', 'nullable', Rule::in(PaymentSupervisionService::SORTS)],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }
}
