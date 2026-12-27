<?php

namespace Tests\Unit\Architecture;

use Illuminate\Support\Arr;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Finder\Finder;

/**
 * P382.02 (TCK-4082) — une phrase de refus que plus rien ne lève se lit comme une règle appliquée : dix-huit traînaient dans
 * `lang/fr/errors.php`, dont le quota d'agents. Chaque code est écrit dans le code de l'application, commentaires exclus, en
 * entier ou, pour un code composé (`"{$domaine}.no_duplicate_to_refund"`), par son dernier morceau entre guillemets.
 */
class CodesDErreurVivantsTest extends TestCase
{
    /** Composés d'un morceau qui n'est pas écrit seul : le statut HTTP, et le motif de `MarkdownRestreint`. */
    private const COMPOSES = ['http.', 'place_text.markdown_'];

    public function test_chaque_code_d_erreur_est_leve_quelque_part(): void
    {
        $racine = dirname(__DIR__, 3);
        $source = '';
        foreach ((new Finder)->files()->name('*.php')->in(array_map(fn (string $d): string => "{$racine}/{$d}", ['app', 'bootstrap', 'config', 'routes']))->exclude('cache') as $fichier) {
            foreach (token_get_all($fichier->getContents()) as $jeton) {
                $source .= is_string($jeton) ? $jeton : (in_array($jeton[0], [T_COMMENT, T_DOC_COMMENT], true) ? ' ' : $jeton[1]);
            }
        }

        $morts = [];
        foreach (array_keys(Arr::dot(require "{$racine}/lang/fr/errors.php")) as $code) {
            $dernier = preg_quote(substr($code, (int) strrpos($code, '.') + 1), '/');
            if (! str_contains($source, $code)
                && preg_match("/(?:'|\"|\\}\\.){$dernier}['\"]/", $source) !== 1
                && ! array_any(self::COMPOSES, fn (string $p): bool => str_starts_with($code, $p))) {
                $morts[] = $code;
            }
        }

        $this->assertSame([], $morts, 'Codes que rien ne lève : appliquez la règle qu\'ils annoncent, ou retirez-les de lang/{fr,en,wo}/errors.php.');
    }
}
