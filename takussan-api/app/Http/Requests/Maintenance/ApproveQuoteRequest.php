<?php

namespace App\Http\Requests\Maintenance;

use App\Http\Requests\BaseFormRequest;
use App\Support\VersionLue;

/** TCK-592 — approuver un devis ; P367.02 — en disant lequel (`quote_version` de la fiche). */
class ApproveQuoteRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        // TCK-592 — ADR-0037 : en `awaiting_owner`, le bailleur du bien seul.
        return $this->user()?->can('decideQuote', $this->route('maintenanceRequest')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['expected_version' => VersionLue::REGLES];
    }
}
