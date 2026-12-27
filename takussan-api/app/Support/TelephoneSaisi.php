<?php

namespace App\Support;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * TCK-590 — un numéro tel qu'un visiteur le TAPE, ramené à la forme E.164 que le SMS exige.
 *
 * Relevé par TCK-588 : un visiteur qui saisissait « 77 123 45 67 » ne recevait jamais son rappel
 * de visite — le numéro était enregistré tel quel, et seul l'agent était prévenu. Au Sénégal, on
 * donne son numéro au format national : le refuser renvoyait le défaut au visiteur, l'accepter
 * sans le normaliser le rendait injoignable. On le normalise, puis `TelephoneJoignable` juge.
 *
 *   `+221 77 123-45.67` → `+221771234567`   séparateurs de saisie retirés
 *   `77 123 45 67`      → `+221771234567`   mobile sénégalais au format national (70, 75-78)
 *   `33 820 12 34`      → `+221338201234`   fixe sénégalais (33, ou 30 depuis P125.05)
 *   `00221771234567`    → `+221771234567`   préfixe international `00`
 *   `221771234567`      → `+221771234567`   indicatif sans `+`
 *
 * TCK-3547 (P301.01) — un numéro COPIÉ porte parfois des caractères qui ne se voient pas : ils partent d'abord
 * ({@see self::sansMarques()}).
 *
 * Rien d'autre n'est deviné : un numéro qui ne prend aucune de ces formes reste tel quel, et la
 * règle le refuse.
 *
 * P125.05 (TCK-2025, décision du porteur) — LE normaliseur de saisie : la fiche client
 * (`CustomerPhoneNormalizer`) et la recherche de la console (`AdminGlobalSearchService::phoneCandidate`)
 * l'appellent, et l'indicatif fixe `30`, que la fiche client acceptait seule, l'est partout. `CanonicalPhone` (expression d'un
 * index) et `PhoneNumber::normalize` (E.164 strict, à l'envoi) restent à part.
 *
 * Vérification adverse, passe 1b :
 *
 *   · **m6** — « +77 123 45 67 » ou « 00 77 123 45 67 » devenaient `+771234567` : un « +7 » à neuf
 *     chiffres, qui a la forme E.164 et ne sera jamais délivré. Comme règle de validation, cette
 *     classe REFUSE (422) un `+` suivi d'un numéro national sénégalais nu — elle n'en fabrique pas
 *     un numéro international. Aucun numéro réel n'a cette forme : la zone +7 et la France (+33)
 *     comptent dix et neuf chiffres nationaux, pas sept.
 *   · **m7** — le fixe (33) est un numéro de CONTACT valable, et ne reçoit pas de SMS :
 *     {@see self::recoitLesSms()}.
 */
final class TelephoneSaisi implements ValidationRule
{
    /** Un `+` devant un numéro national sénégalais nu : l'indicatif manque, il n'est pas « +7 ». */
    private const INDICATIF_MANQUANT = '/^\+(?:7[05678]|3[03])\d{7}$/';

    /** Mobile (70, 75, 76, 77, 78) ou fixe (30, 33) sénégalais : 9 chiffres, sans indicatif. */
    public const NATIONAL_SENEGAL = '/^(?:7[05678]|3[03])\d{7}$/';

    public static function normaliser(mixed $value): mixed
    {
        if (! is_string($value)) {
            return $value;
        }

        $numero = preg_replace('/[\s.\-()\/]+/u', '', self::sansMarques($value)) ?? $value;

        if (str_starts_with($numero, '00')) {
            $numero = '+'.substr($numero, 2);
        }
        if (preg_match('/^221\d{9}$/', $numero) === 1) {
            return '+'.$numero;
        }
        if (preg_match(self::NATIONAL_SENEGAL, $numero) === 1) {
            return '+221'.$numero;
        }

        return $numero;
    }

    /**
     * TCK-3547 (P301.01) — les caractères de format (`\p{Cf}` : marques de sens d'écriture, largeur nulle)
     * retirés, et tout tiret (`\p{Pd}`, dont l'insécable U+2011) ramené au tiret ordinaire. Rien d'autre : le pont
     * s'en sert sans deviner d'indicatif. Hors UTF-8, la valeur est rendue telle quelle. `lib/phone.ts` fait de même.
     */
    public static function sansMarques(string $value): string
    {
        return preg_replace(['/\p{Cf}+/u', '/\p{Pd}/u'], ['', '-'], $value) ?? $value;
    }

    /**
     * Ce numéro (normalisé) peut-il recevoir un SMS ? Un fixe sénégalais, non. Hors du Sénégal,
     * rien ne permet d'en juger ici : on laisse l'opérateur trancher.
     */
    public static function recoitLesSms(?string $numero): bool
    {
        if ($numero === null || $numero === '') {
            return false;
        }

        return ! str_starts_with($numero, '+221') || preg_match('/^\+2217[05678]\d{7}$/', $numero) === 1;
    }

    /** Appliquée APRÈS {@see self::normaliser()} (dans `prepareForValidation`). */
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_string($value) && preg_match(self::INDICATIF_MANQUANT, $value) === 1) {
            $fail(__('leads.phone_country_code'));
        }
    }
}
