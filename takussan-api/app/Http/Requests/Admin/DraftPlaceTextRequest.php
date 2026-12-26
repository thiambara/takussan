<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * P330.06 (ADR-0153) — faire rédiger un brouillon REMPLACE le texte : la demande nomme la version lue, comme
 * l'enregistrement ({@see UpdatePlaceTextRequest::versionLue()}).
 */
class DraftPlaceTextRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return UpdatePlaceTextRequest::versionLue();
    }
}
