<?php

namespace App\Ai\Agents;

use App\Http\Requests\Admin\UpdatePlaceTextRequest;
use App\Services\Places\BrouillonDeTexteDeLieu;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Laravel\Ai\Contracts\HasStructuredOutput;

/**
 * TCK-3027 (ADR-0141 § 5) — l'agent de `places.texte` : un chapeau et un corps en Markdown restreint pour la
 * page d'un lieu. Ni outil ni compétence. Strict sur aucun pilote : le code relit la sortie avec les règles de
 * la saisie ({@see BrouillonDeTexteDeLieu}) et n'écrit rien si elle ne passe pas.
 */
final class PlaceTextDraft extends SocleAgent implements HasStructuredOutput
{
    /**
     * Le brouillon se rédige DANS une requête web (60 s, `docker/php.ini`), comme le message d'accord du Radar
     * ({@see RadarConsentMessage::REQUEST_BUDGET_SECONDS}) : tous les maillons y tiennent, avec la marge de la réponse.
     */
    public const REQUEST_BUDGET_SECONDS = 40;

    public const SDK_RETRY_WAIT_SECONDS = RadarExtraction::SDK_RETRY_WAIT_SECONDS;

    public const MIN_TIMEOUT_SECONDS = RadarExtraction::MIN_TIMEOUT_SECONDS;

    /** (budget − attente de nouvelle tentative × maillons) ÷ maillons, jamais sous le plancher ni au-delà du socle. */
    public function timeout(): int
    {
        $links = $this->chainLength();
        $share = intdiv(self::REQUEST_BUDGET_SECONDS - self::SDK_RETRY_WAIT_SECONDS * $links, $links);

        return max(self::MIN_TIMEOUT_SECONDS, min(parent::timeout(), $share));
    }

    protected function strictDrivers(): array
    {
        return [];
    }

    /** @return array<string, Type> */
    public function schema(JsonSchema $schema): array
    {
        return [
            'intro' => $schema->string()
                ->description('Le chapeau : deux phrases au plus, '.UpdatePlaceTextRequest::INTRO_MAX.' caractères au plus, sans Markdown.')
                ->required(),
            'body' => $schema->string()
                ->description('Le corps, en Markdown restreint : titres ## et ###, paragraphes, listes, aucun lien externe ni HTML.')
                ->required(),
        ];
    }
}
