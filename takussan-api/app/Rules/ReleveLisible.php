<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Http\UploadedFile;

/**
 * P301.07 (TCK-3655) — un relevé dont le contenu n'est pas du texte (octet nul, `0x1A` final d'un vieux tableur, UTF-16
 * sans marque d'ordre) : `finfo` y lit un binaire, et la règle `mimes` disait « doit être un fichier csv, txt, ofx » à
 * qui en avait envoyé un. Ne juge que ce que `mimes` refuserait, et se place avant elle, sous `bail`.
 */
class ReleveLisible implements ValidationRule
{
    /** @param list<string> $extensions celles que `mimes` admet */
    public function __construct(private readonly array $extensions) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! $value instanceof UploadedFile
            || ! in_array(strtolower($value->getClientOriginalExtension()), $this->extensions, true)
            || in_array($value->guessExtension(), $this->extensions, true)) {
            return;
        }
        if (preg_match('/[\x00-\x08\x0E-\x1A\x1C-\x1F]/', (string) file_get_contents($value->getRealPath())) === 1) {
            $fail('reconciliation.validation.file_unreadable_characters')->translate();
        }
    }
}
