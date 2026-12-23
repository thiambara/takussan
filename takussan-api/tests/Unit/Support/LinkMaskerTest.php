<?php

namespace Tests\Unit\Support;

use App\Support\LinkMasker;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** TCK-3217 (P261.11) — ce qui est un lien, et ce qui n'en est pas un. */
class LinkMaskerTest extends TestCase
{
    /** @return array<string, array{string, string}> */
    public static function textes(): array
    {
        return [
            'https avec jeton' => ['Voici https://exemple.test/partage/abcDEF?jeton=s3cret#x, merci', 'Voici [LIEN] merci'],
            'majuscules' => ['HTTPS://EXEMPLE.TEST/ABC', '[LIEN]'],
            'autre schéma' => ['whatsapp://send?phone=221771234567', '[LIEN]'],
            'www' => ['voir www.exemple.test/a', 'voir [LIEN]'],
            'domaine et chemin, sans schéma' => ['(exemple.test/partage/abc', '([LIEN]'],
            'domaine et requête' => ['exemple.test?jeton=abc fin', '[LIEN] fin'],
            'port' => ['exemple.test:8080/abc', '[LIEN]'],
            'accent collé au domaine' => ['maison-éléphant.sn/abc', '[LIEN]'],
            'wa.me' => ['wa.me/221771234567', '[LIEN]'],
            'identifiants dans le lien' => ['https://awa:secret@exemple.test/abc', '[LIEN]'],
            'nom et domaine collés à un chemin' => ['awa@exemple.test/abc', '[LIEN]'],
            'adresse électronique dans la requête' => ['https://exemple.test/?a=awa@exemple.sn&jeton=abc', '[LIEN]'],
            'retour à la ligne' => ["https://exemple.test/a\nBonjour", "[LIEN]\nBonjour"],
            'UTF-8 invalide' => ["\xB1 https://exemple.test/abc", '? [LIEN]'],

            'domaine seul' => ['Le site exemple.test est en ligne', 'Le site exemple.test est en ligne'],
            'adresse électronique' => ['awa.diop@exemple.sn', 'awa.diop@exemple.sn'],
            'phrases collées' => ['Merci.Vous venez ? D’accord.Merci?', 'Merci.Vous venez ? D’accord.Merci?'],
            'dates, prix, abréviations' => ['Le 12/01/2027, 150.000 F/mois, et/ou M. Diop, 10h30.', 'Le 12/01/2027, 150.000 F/mois, et/ou M. Diop, 10h30.'],
            'date ISO' => ['2026-12-23T10:00:00+00:00', '2026-12-23T10:00:00+00:00'],
        ];
    }

    #[DataProvider('textes')]
    public function test_masque_les_liens_et_eux_seuls(string $texte, string $attendu): void
    {
        $this->assertSame($attendu, LinkMasker::mask($texte));
    }

    public function test_un_long_texte_sans_espace_reste_lisible_en_temps_lineaire(): void
    {
        foreach (['a', 'a.', 'a@', 'www', '1-', 'ab.cd'] as $motif) {
            $texte = str_repeat($motif, 20_000);
            $this->assertSame($texte, LinkMasker::mask($texte));
        }
    }
}
