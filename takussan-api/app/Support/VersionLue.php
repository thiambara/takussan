<?php

namespace App\Support;

/**
 * P367 (ADR-0153, amendement du 2026-12-27) — un accord dit quelle version la personne a lue.
 *
 * L'API sert l'empreinte de ce qui s'accepte ; l'écran la renvoie avec le geste (`expected_version`), et le service la
 * compare SOUS LE VERROU de la ligne. Absente (une page ouverte avant ce changement), rien n'est comparé.
 */
final class VersionLue
{
    /** Les règles du champ `expected_version`. */
    public const REGLES = ['sometimes', 'nullable', 'string', 'max:64'];

    /** @param  array<string, mixed>  $contenu  ce que la personne a sous les yeux, en valeurs simples */
    public static function empreinte(array $contenu): string
    {
        return hash('sha256', (string) json_encode($contenu, JSON_UNESCAPED_UNICODE));
    }

    public static function exiger(?string $lue, ?string $actuelle): void
    {
        abort_code_if($lue !== null && $lue !== $actuelle, 409, 'common.changed_since_read');
    }
}
