<?php

namespace App\Http\Requests\Admin;

use App\Http\Middleware\EnsureSuperAdmin;
use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\PlatformProfileLevel;
use Illuminate\Validation\Rule;

/**
 * TCK-3081 (ADR-0047, amendement du 2026-12-03) — `POST /api/admin/super-admins/{user}/level` : changer le
 * niveau d'un opérateur actif. La route ne déclare aucun geste : `super_admin` seul ({@see EnsureSuperAdmin}),
 * et le service le revérifie sous verrou. Motif journalisé et transmis aux pairs.
 */
class ChangePlatformOperatorLevelRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'level' => ['required', 'string', Rule::enum(PlatformProfileLevel::class)],
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ];
    }
}
