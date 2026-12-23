<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\ReferentialStatus;
use Illuminate\Validation\Rule;

/** TCK-3056 — bornes de `GET /api/admin/tags`, la liste de la console (la garde est le middleware `super-admin`). */
class ListAdminTagsRequest extends BaseFormRequest
{
    public const KINDS = ['amenity', 'label'];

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
            'filter.kind' => ['sometimes', 'nullable', Rule::in(self::KINDS)],
            'filter.status' => ['sometimes', 'nullable', Rule::enum(ReferentialStatus::class)],
            'filter.search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:'.self::PER_PAGE_MAX],
        ];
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
