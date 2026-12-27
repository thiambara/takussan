<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\DeclareLaRepriseDuBail;

/** `POST /api/leases/{lease}/signature-request` — la déclaration d'un bail déjà commencé (ADR-0152, TCK-3756). */
class RequestLeaseSignatureRequest extends BaseFormRequest
{
    use DeclareLaRepriseDuBail;

    public function authorize(): bool
    {
        return $this->user()?->can('requestSignature', $this->route('lease')) === true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return $this->reglesDeLaReprise($this->route('lease'));
    }
}
