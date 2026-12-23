<?php

namespace App\Http\Requests\Public;

use App\Http\Requests\BaseFormRequest;
use App\Models\WebVitalSample;
use Illuminate\Validation\Rule;

/**
 * TCK-3025 (ADR-0141 § 6) — une mesure de Core Web Vitals envoyée par le navigateur d'un visiteur du site public,
 * sans compte. **Chaque champ texte est pris dans une liste fermée** ({@see WebVitalSample}) : c'est ce qui garde
 * un chemin, une adresse ou un agent utilisateur hors de la table — un gabarit libre en serait la porte. Aucun
 * autre champ n'est lu (`validated()` seul est écrit).
 *
 * `authorize()` rend `true` : le point d'entrée est public, la barrière est le limiteur `public-web-vitals`.
 */
class StoreWebVitalRequest extends BaseFormRequest
{
    /** Une valeur au-delà (10 minutes, ou un CLS de 100) n'est pas une mesure ; elle déborderait `decimal(12,4)`. */
    public const MAX_VALUE = 600000;

    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'template' => ['required', 'string', Rule::in(WebVitalSample::TEMPLATES)],
            'metric' => ['required', 'string', Rule::in(WebVitalSample::METRICS)],
            'value' => ['required', 'numeric', 'min:0', 'max:'.self::MAX_VALUE],
            'rating' => ['required', 'string', Rule::in(WebVitalSample::RATINGS)],
            'device' => ['required', 'string', Rule::in(WebVitalSample::DEVICES)],
            'connection' => ['nullable', 'string', Rule::in(WebVitalSample::CONNECTIONS)],
            'locale' => ['required', 'string', Rule::in(WebVitalSample::LOCALES)],
        ];
    }
}
