<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Services\Referentials\ReferentialProposals;
use Illuminate\Validation\Rule;

/** TCK-3056 — bornes de `GET /api/admin/referentials/proposals` (la garde est le middleware `super-admin`). */
class ListReferentialProposalsRequest extends BaseFormRequest
{
    public const PER_PAGE_MAX = 100;

    public const PER_PAGE_DEFAULT = 20;

    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    public function rules(): array
    {
        return [
            'filter' => ['sometimes', 'array'],
            'filter.kind' => ['sometimes', 'nullable', Rule::in(ReferentialProposals::KINDS)],
            'sort' => ['sometimes', 'nullable', Rule::in(['oldest'])],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:'.self::PER_PAGE_MAX],
        ];
    }

    /** @return list<string> */
    public function genres(): array
    {
        $genre = $this->validated('filter.kind');

        return $genre !== null ? [(string) $genre] : ReferentialProposals::KINDS;
    }

    public function taillePage(): int
    {
        return (int) ($this->validated('per_page') ?? self::PER_PAGE_DEFAULT);
    }

    public function numeroPage(): int
    {
        return (int) ($this->validated('page') ?? 1);
    }
}
