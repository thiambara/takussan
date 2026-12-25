<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * P301.04, P301.07 (TCK-3651) — un mot de passe à octet nul est refusé, jamais réparé : bcrypt le rejette par une
 * exception (500), et le retirer poserait un autre mot de passe que celui reçu.
 */
class MotDePasseSansOctetNul implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_string($value) && str_contains($value, "\0")) {
            $fail('validation.rules.password_null_byte')->translate();
        }
    }
}
