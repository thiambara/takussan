<?php

namespace App\Support;

use RuntimeException;

/**
 * TCK-3217 (ADR-0131, amendement du 2026-12-23) — masque les liens d'un texte avant son envoi à un fournisseur d'IA : un
 * lien peut porter un jeton d'accès (partage de document, réinitialisation, réunion). Le lien entier devient un jeton.
 *
 * Est un lien : un schéma suivi de `://`, un `www.`, ou un domaine suivi d'un chemin, d'une requête ou d'un fragment
 * (`exemple.test/partage/abc`), jusqu'à la prochaine espace. Par excès, comme {@see PhoneMasker} : « demain.Eau/gaz », sans
 * espace après le point, part avec. Un domaine seul (`exemple.test`) reste : il ne porte pas de jeton.
 *
 * À passer AVANT le masquage des numéros et des adresses électroniques, dont les jetons couperaient un lien.
 */
final class LinkMasker
{
    public const TOKEN = '[LIEN]';

    /** Le schéma est borné, et le domaine nu commence en début de mot en emportant un « nom@ » collé : balayage linéaire. */
    private const LINK = '~[a-z][a-z0-9+.\-]{0,30}://\S+|(?<![\p{L}\p{N}])www\.\S+'
        .'|(?<![\p{L}\p{N}._%+\-])(?:[\p{L}\p{N}._%+\-]++@)?+(?:[\p{L}\p{N}_\-]++\.)+\p{L}{2,}+(?::\d{2,5})?(?:/\S+|[?#][^\s?!]\S*)~iu';

    /** Échoue fermé : purge l'UTF-8 invalide puis relance, et lève plutôt que de rendre le texte brut. */
    public static function mask(string $text): string
    {
        return preg_replace(self::LINK, self::TOKEN, $text)
            ?? preg_replace(self::LINK, self::TOKEN, mb_scrub($text, 'UTF-8'))
            ?? throw new RuntimeException('ai.link_mask_failed');
    }
}
