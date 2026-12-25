<?php

namespace App\Services\Webhooks;

use Illuminate\Http\Request;

/**
 * TCK-3649 (P301.02 ; ADR-0051, amendement du 2026-12-25) — un corps annoncé en JSON qui ne se décode pas n'est ni
 * réparé ni traité. Laravel en rend une entrée VIDE, sans erreur : le webhook était acquitté 200, et perdu.
 *
 * Se juge après la signature, avant de lire le corps : par {@see WebhookJournal::authenticated()} pour tous les canaux,
 * par le pilote de paiement (qui lit entre la signature et le journal), et par le rejeu.
 */
final class CorpsDeWebhook
{
    public static function estIllisible(Request $request): bool
    {
        if ($request->isMethod('GET') || ! $request->isJson()) {
            return false;
        }
        $corps = $request->getContent();

        return $corps !== '' && ! json_validate($corps);
    }

    /** @throws CorpsDeWebhookIllisible 500 : le fournisseur renvoie, la ligne se ferme `failed`. */
    public static function exigerLisible(Request $request): void
    {
        if (self::estIllisible($request)) {
            throw new CorpsDeWebhookIllisible;
        }
    }
}
