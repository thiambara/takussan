<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * TCK-3027 (ADR-0141 § 5, models-spec § 137) — le Markdown RESTREINT du corps d'un texte de lieu :
 * titres de niveau 2 et 3, paragraphes, listes (`- `, `* `, `1. `), gras (`**…**`) et liens INTERNES
 * (`[texte](/chemin)`). Rien d'autre.
 *
 * Refusé, avec le premier motif trouvé ({@see self::motifDeRefus()}) :
 *  - `html` : une balise ou un commentaire (`<a`, `</p>`, `<!--`) ;
 *  - `image` : `![…](…)` ;
 *  - `heading` : un titre de niveau 1, ou de niveau 4 et plus (le titre de la page est le nom du lieu) ;
 *  - `external_link` : un lien dont la cible n'est pas un chemin du site (`/…`, jamais `//…`) ;
 *  - `code` : un bloc de code (``` ou ~~~) ou un tableau (`|`) — le rendu du site n'en a pas.
 *
 * Le même jugement sert à la saisie (`UpdatePlaceTextRequest`) et au brouillon de l'IA
 * (`BrouillonDeTexteDeLieu`), dont la sortie n'est contrainte par aucun mode strict : un brouillon qui
 * ne passe pas n'est pas écrit. Le rendu du front (`takussan-web/src/lib/places/markdown-restreint.ts`)
 * ne sait de toute façon lire que cette grammaire, sans jamais injecter de HTML.
 */
class MarkdownRestreint implements ValidationRule
{
    public static function motifDeRefus(string $texte): ?string
    {
        if (preg_match('~<\s*[a-zA-Z/!?]~', $texte) === 1) {
            return 'html';
        }
        if (preg_match('~!\[[^\]]*\]\(~', $texte) === 1) {
            return 'image';
        }
        foreach (preg_split('~\R~', $texte) ?: [] as $ligne) {
            $l = ltrim($ligne);
            if (preg_match('~^(#{1}|#{4,})(\s|$)~', $l) === 1) {
                return 'heading';
            }
            if (str_starts_with($l, '```') || str_starts_with($l, '~~~') || str_starts_with($l, '|')) {
                return 'code';
            }
        }
        if (preg_match_all('~\]\(\s*([^)\s]*)~', $texte, $liens) > 0) {
            foreach ($liens[1] as $cible) {
                if (! str_starts_with($cible, '/') || str_starts_with($cible, '//') || str_contains($cible, '\\')) {
                    return 'external_link';
                }
            }
        }

        return null;
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value)) {
            return;
        }
        $motif = self::motifDeRefus($value);
        if ($motif !== null) {
            $fail(__('errors.place_text.markdown_'.$motif));
        }
    }
}
