<?php

namespace App\Services\Notifications\Sms;

/**
 * TCK-102 — Estimate the number of billed segments for a message.
 *
 * Heuristic only — providers ultimately bill from their own counter,
 * but we need a local estimate for cost tracking and for the Mtarget
 * `allowunicode=true` decision.
 *
 * GSM-7 alphabet: 160 chars / segment, 153 / segment when concatenated.
 * UCS-2 (any char outside the GSM-7 set): 70 / segment, 67 / segment
 * when concatenated.
 *
 * TCK-4102 — l'alphabet est celui de la norme (3GPP TS 23.038), pas l'ASCII : `é`, `è`, `à` et `ù` y sont, `ç`, `ê`
 * et `ô` non. Compter tout accent en UCS-2 doublait, ou plus, le coût estimé d'un SMS français ordinaire.
 */
final class SmsSegmentCalculator
{
    /** L'alphabet par défaut : un septet par caractère. */
    private const GSM7 = "@£\$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";

    /** La table d'extension : un échappement puis le caractère, soit deux septets. */
    private const GSM7_EXTENSION = "\f^{}\\[~]|€";

    public static function isUnicode(string $message): bool
    {
        return preg_match('/[^'.preg_quote(self::GSM7.self::GSM7_EXTENSION, '/').']/u', $message) === 1;
    }

    public static function segmentsCount(string $message): int
    {
        if ($message === '') {
            return 0;
        }
        if (self::isUnicode($message)) {
            // Des unités UTF-16 : un emoji en vaut deux.
            $length = intdiv(strlen(mb_convert_encoding($message, 'UTF-16BE', 'UTF-8')), 2);

            return $length <= 70 ? 1 : (int) ceil($length / 67);
        }
        $length = mb_strlen($message) + (int) preg_match_all('/['.preg_quote(self::GSM7_EXTENSION, '/').']/u', $message);

        return $length <= 160 ? 1 : (int) ceil($length / 153);
    }
}
