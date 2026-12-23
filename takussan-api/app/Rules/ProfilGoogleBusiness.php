<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * TCK-3033 (ADR-0141 § 7) — l'adresse d'un profil Google Business, et rien d'autre.
 *
 * Elle part en `sameAs` du JSON-LD de la fiche publique d'une agence : une affirmation d'identité
 * faite aux moteurs en notre nom. Une adresse quelconque y ferait dire à Takussan que l'agence
 * « est aussi » n'importe quel site. D'où une **liste fermée d'hôtes** :
 *
 *   · `google.com` et ses sous-domaines (`www.google.com`, `business.google.com`, `maps.google.com`…) ;
 *   · `g.page` et `maps.app.goo.gl` (les liens courts que Google donne au titulaire), exactement.
 *
 * ⚠ L'hôte est lu par une expression sur la CHAÎNE, pas par `parse_url` : l'autorité ne peut contenir
 * que des lettres, des chiffres, des points et des tirets. Ni identifiants (`https://g.page@exemple.com`),
 * ni port, ni barre oblique inverse (`https://exemple.com\@g.page` — PHP et les navigateurs n'en lisent
 * pas le même hôte). `https://` seul, en minuscules. Le même prédicat existe côté front
 * (`takussan-web/src/lib/profil-google.ts`) : le JSON-LD le rejoue, et n'émet jamais une adresse refusée.
 */
class ProfilGoogleBusiness implements ValidationRule
{
    /** Les hôtes admis exactement ; `google.com` admet en plus ses sous-domaines. */
    public const HOTES = ['google.com', 'g.page', 'maps.app.goo.gl'];

    public static function estAdmise(mixed $valeur): bool
    {
        if (! is_string($valeur) || preg_match('~^https://([a-z0-9.-]+)(?:[/?#]|$)~i', $valeur, $m) !== 1) {
            return false;
        }
        if (preg_match('~\s~', $valeur) === 1) {
            return false;
        }
        $hote = strtolower($m[1]);
        // Ni `https://.google.com`, ni `https://x..google.com` : des étiquettes non vides.
        if (str_starts_with($hote, '.') || str_contains($hote, '..')) {
            return false;
        }

        return in_array($hote, self::HOTES, true) || str_ends_with($hote, '.google.com');
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null || $value === '') {
            return;
        }
        if (! self::estAdmise($value)) {
            $fail(__('validation.url', ['attribute' => $attribute]));
        }
    }
}
