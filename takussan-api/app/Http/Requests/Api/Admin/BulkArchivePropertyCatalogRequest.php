<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3053 — l'archivage en lot de la console : 50 biens au plus, et un motif TOUJOURS donné (gardé au journal de
 * chaque bien). Archiver n'est pas retirer : sans verrou, l'agence peut rouvrir.
 */
class BulkArchivePropertyCatalogRequest extends BaseFormRequest
{
    public const MAX_IDS = 50;

    /** La route est gardée par `super-admin` sans geste déclaré : `super_admin` seul. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'ids' => ['required', 'array', 'min:1', 'max:'.self::MAX_IDS],
            'ids.*' => ['integer', 'min:1', 'distinct'],
            'reason' => ['required', 'string', 'max:500'],
        ];
    }
}
