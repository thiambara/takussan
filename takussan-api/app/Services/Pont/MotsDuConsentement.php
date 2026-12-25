<?php

namespace App\Services\Pont;

use Normalizer;

/**
 * TCK-2980 (ADR-0132 § 3) — STOP, ARRET et START, EXACTS : le mot seul, aux espaces, à la casse, à la ponctuation
 * finale et aux marques invisibles près, accents repliés (« Arrêt. »). Tout autre texte, même un refus (« stop svp »),
 * est un message ordinaire. {@see motSeul()} est la règle, que `RadarWhatsappInbox::isStop` partage.
 */
final class MotsDuConsentement
{
    public const STOP = 'stop';

    public const START = 'start';

    /** @var array<string, string> mot replié => effet */
    private const MOTS = ['stop' => self::STOP, 'arret' => self::STOP, 'start' => self::START];

    /** L'effet du texte (`stop`, `start`), ou `null` : un message ordinaire. */
    public static function effet(?string $texte): ?string
    {
        return self::MOTS[self::motSeul($texte) ?? ''] ?? null;
    }

    /**
     * Le mot que porte le texte à lui seul, replié ; `null` s'il porte autre chose. Une marque invisible (TCK-3653 :
     * format, contrôle, sélecteur de variante) ne compte pas : la personne voit le mot seul. Un retour à la ligne ou une
     * tabulation, eux, séparent : ils restent des espaces.
     */
    public static function motSeul(?string $texte): ?string
    {
        $visible = preg_replace('/(?!\s)[\p{Cf}\p{Cc}]|[\x{180B}-\x{180D}\x{180F}\x{FE00}-\x{FE0F}\x{E0100}-\x{E01EF}]/u', '', (string) $texte);
        if ($visible === null || preg_match('/^\s*(\p{L}+)\s*[.!?…]*\s*$/u', $visible, $m) !== 1) {
            return null;
        }

        return self::replier($m[1]);
    }

    private static function replier(string $mot): string
    {
        $decompose = Normalizer::normalize($mot, Normalizer::FORM_D);

        return mb_strtolower((string) preg_replace('/\p{Mn}+/u', '', $decompose === false ? $mot : $decompose));
    }
}
