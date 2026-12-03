<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use Illuminate\Http\UploadedFile;

/**
 * TCK-3066 (audit 12, chantier D) — la source qu'on ajoute à une annonce dont l'extraction a échoué : EXACTEMENT un
 * texte collé (`text`) ou des captures (`captures`), aux bornes de la saisie (`StoreRadarListingRequest`,
 * `config/radar.php`). L'étape (`extraction_failed` seulement) se juge sous verrou, dans `RadarListingIntake::addSource()`.
 */
class AddRadarListingSourceRequest extends BaseFormRequest
{
    /** Gardée par `super-admin` + `platform-can:platform.radar.operate` sur la route. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $intake = config('radar.intake');
        $captures = config('radar.captures');

        return [
            'text' => ['required_without:captures', 'prohibits:captures', 'string', 'min:'.$intake['text_min_chars'], 'max:'.$intake['text_max_chars']],
            'captures' => ['required_without:text', 'prohibits:text', 'array', 'min:1', 'max:'.$captures['max_files']],
            'captures.*' => ['required', 'file', 'mimetypes:'.implode(',', $captures['mimes']), 'max:'.$captures['max_kilobytes']],
        ];
    }

    public function text(): ?string
    {
        $text = $this->validated('text');

        return is_string($text) ? $text : null;
    }

    /** @return list<UploadedFile> */
    public function captures(): array
    {
        return $this->validated('captures') === null ? [] : array_values((array) $this->file('captures'));
    }
}
