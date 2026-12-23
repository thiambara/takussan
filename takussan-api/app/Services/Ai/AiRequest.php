<?php

namespace App\Services\Ai;

use App\Models\Enums\AiDataClass;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-2383 — ce qu'une fonctionnalité demande au socle. `input` est déjà mis en forme par l'usage,
 * le contenu externe délimité comme une donnée par `ExternalContent::wrap()` (ADR-0076 §10). `dataClasses` déclare ce que la
 * charge contient ; `link` impose un maillon (évaluation d'un candidat, test de connexion).
 * `chainLength` (P274.03) : la longueur de la chaîne visée par ce maillon imposé, pour qu'il joue avec le délai qu'il y aurait.
 */
final readonly class AiRequest
{
    /**
     * @param  list<AiDataClass>  $dataClasses
     * @param  list<mixed>  $attachments  pièces jointes du SDK (`Laravel\Ai\Files\*`)
     */
    public function __construct(
        public string $usageKey,
        public string $input,
        public array $dataClasses = [AiDataClass::Publique],
        public ?User $actor = null,
        public ?int $agencyId = null,
        public ?Model $subject = null,
        public array $attachments = [],
        public ?ModelLink $link = null,
        public bool $evaluation = false,
        public ?int $chainLength = null,
    ) {}
}
