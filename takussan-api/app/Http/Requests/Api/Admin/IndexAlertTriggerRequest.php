<?php

namespace App\Http\Requests\Api\Admin;

use App\Domain\Alerts\AlertableEvents;
use App\Http\Requests\BaseFormRequest;
use App\Models\AlertTrigger;
use App\Rules\JourIso;
use Closure;
use Illuminate\Validation\Rule;

/**
 * TCK-3034 (ADR-0142 § 7) — `GET /api/admin/alert-triggers` et `…/summary` : `filter[family]`, `filter[state]`
 * (`to_see` · `seen` · `resolved`), `filter[event]`, `filter[since]` (30 jours par défaut), `sort=-triggered_at`,
 * `include=deliveries,acknowledgedBy`. Le geste est porté par la route (`platform.health.view`) ; la portée par
 * niveau, par `AlertTriggerService`.
 */
class IndexAlertTriggerRequest extends BaseFormRequest
{
    public const INCLUDES = ['deliveries', 'acknowledgedBy'];

    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return self::filterRules() + [
            'sort' => ['sometimes', 'nullable', Rule::in(['-triggered_at', 'triggered_at'])],
            'include' => ['bail', 'sometimes', 'nullable', 'string', 'max:60', function (string $attribute, mixed $value, Closure $fail): void {
                if (! is_string($value)) {
                    return;
                }
                foreach (explode(',', $value) as $include) {
                    if (! in_array(trim($include), self::INCLUDES, true)) {
                        $fail('validation.in')->translate();
                    }
                }
            }],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }

    /**
     * Les filtres de l'index, que `acknowledge-all` accepte aussi.
     *
     * @return array<string, mixed>
     */
    public static function filterRules(): array
    {
        return [
            'filter' => ['sometimes', 'array'],
            'filter.family' => ['sometimes', 'nullable', Rule::in(AlertableEvents::families())],
            'filter.state' => ['sometimes', 'nullable', Rule::in([AlertTrigger::STATE_TO_SEE, AlertTrigger::STATE_SEEN, AlertTrigger::STATE_RESOLVED])],
            'filter.event' => ['sometimes', 'nullable', Rule::in(AlertableEvents::keys())],
            'filter.since' => ['sometimes', 'nullable', 'date', new JourIso],
        ];
    }

    /** @return array{family?: string|null, state?: string|null, event?: string|null, since?: string|null} */
    public function filters(): array
    {
        return (array) ($this->validated()['filter'] ?? []);
    }

    /** @return list<string> */
    public function includes(): array
    {
        $raw = (string) ($this->validated()['include'] ?? '');

        return array_values(array_filter(array_map('trim', explode(',', $raw))));
    }

    public function ascending(): bool
    {
        return ($this->validated()['sort'] ?? '-triggered_at') === 'triggered_at';
    }

    public function taillePage(): int
    {
        return (int) ($this->validated()['per_page'] ?? 20);
    }
}
