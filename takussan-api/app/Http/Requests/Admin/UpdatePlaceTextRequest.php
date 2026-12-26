<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Rules\InstantIso;
use App\Rules\MarkdownRestreint;

/**
 * TCK-3027 (ADR-0141 § 5) — enregistrer le texte d'un lieu dans une langue (console super-admin).
 *
 * Seuls `intro`, `body` et `author_name` s'écrivent : la publication et la relecture ne passent
 * QUE par `POST …/publish`, qui signe au nom de l'appelant. Un corps qui porterait `published_at`
 * ou `reviewed_by_id` n'a pas de règle ici, et le contrôleur n'écrit que `validated()`.
 */
class UpdatePlaceTextRequest extends BaseFormRequest
{
    /** Le chapeau sert aussi de `meta description` : la colonne en borne la longueur. */
    public const INTRO_MAX = 320;

    /** Une page de lieu, pas un guide : environ 900 mots au plus. */
    public const BODY_MAX = 6000;

    public const AUTHOR_MAX = 120;

    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return self::regles() + self::versionLue();
    }

    /**
     * P330.06 (ADR-0153) — la version que l'écran a lue, `null` quand il n'y avait pas de texte. La clé est exigée : sans
     * elle, l'écriture remplacerait sans le savoir le texte d'un autre (409 `place_text.changed`).
     *
     * @return array<string, mixed>
     */
    public static function versionLue(): array
    {
        return ['updated_at' => ['present', 'nullable', 'date', new InstantIso]];
    }

    /**
     * Les mêmes règles jugent la saisie et la sortie du brouillon de l'IA (`BrouillonDeTexteDeLieu`).
     *
     * @return array<string, mixed>
     */
    public static function regles(): array
    {
        return [
            'intro' => ['required', 'string', 'max:'.self::INTRO_MAX],
            'body' => ['required', 'string', 'max:'.self::BODY_MAX, new MarkdownRestreint],
            'author_name' => ['required', 'string', 'max:'.self::AUTHOR_MAX],
        ];
    }
}
