<?php

namespace App\Services\Ai;

use App\Ai\Usages\ConnectionTestUsage;
use App\Ai\Usages\FilBrouillonUsage;
use App\Ai\Usages\FilPromessesUsage;
use App\Ai\Usages\FilQuestionUsage;
use App\Ai\Usages\FilResumeUsage;
use App\Ai\Usages\FilTranscriptionUsage;
use App\Ai\Usages\PlaceTextDraftUsage;
use App\Ai\Usages\RadarConsentMessageUsage;
use App\Ai\Usages\RadarConsentVerificationUsage;
use App\Ai\Usages\RadarDemandTargetsUsage;
use App\Ai\Usages\RadarEmbeddingUsage;
use App\Ai\Usages\RadarExtractionUsage;
use App\Ai\Usages\SearchAliasesUsage;
use App\Models\Enums\AiModelRole;
use InvalidArgumentException;

/**
 * TCK-2383 (ADR-0076 §4) — le catalogue FERMÉ des usages : un usage absent d'ici n'existe pas, et
 * `scripts/check-ai-usages.mjs` casse sur un fichier de `app/Ai/Usages/` qui n'y serait pas listé.
 *
 * Les usages qu'éprouve le candidat d'un rôle ne se lisent pas ici, sur le seul rôle déclaré : ils
 * dépendent des cas (une capture se joue en `vision`) — `EvaluationRunner::usagesForRole()` (TCK-2386).
 */
final class AiUsageRegistry
{
    /** @var list<class-string<AiUsage>> */
    public const USAGES = [
        ConnectionTestUsage::class,
        RadarExtractionUsage::class,
        RadarConsentMessageUsage::class,
        RadarConsentVerificationUsage::class,
        RadarEmbeddingUsage::class,
        RadarDemandTargetsUsage::class,
        SearchAliasesUsage::class,
        // TCK-2974 (ADR-0131) — le copilote du fil.
        FilResumeUsage::class,
        // TCK-2975 (ADR-0131 § 3) — « Demander au fil » et le brouillon d'une réponse.
        FilQuestionUsage::class,
        FilBrouillonUsage::class,
        FilPromessesUsage::class,
        // TCK-2976 (ADR-0131 § 7) — la transcription d'une note vocale, par AiGateway::transcribe().
        FilTranscriptionUsage::class,
        // TCK-3027 (ADR-0141 § 5) — le brouillon du texte d'un lieu, relu et signé avant toute publication.
        PlaceTextDraftUsage::class,
    ];

    /** @var array<string, AiUsage> */
    private array $usages = [];

    /** @param  list<class-string<AiUsage>>|null  $classes  remplace le catalogue (tests seulement) */
    public function __construct(?array $classes = null)
    {
        foreach ($classes ?? self::USAGES as $class) {
            $usage = new $class;
            $this->usages[$usage->key()] = $usage;
        }
    }

    public function get(string $key): AiUsage
    {
        return $this->usages[$key] ?? throw new InvalidArgumentException('ai.usage_unknown');
    }

    public function has(string $key): bool
    {
        return isset($this->usages[$key]);
    }

    /**
     * P274.03, P274.07 — les rôles qu'un usage peut jouer : le sien, et `vision` pour ses captures ({@see AiGateway::roleFor()}).
     *
     * @return non-empty-list<AiModelRole>
     */
    public function rolesOf(AiUsage $usage): array
    {
        return $usage instanceof AttachmentsUseVision && $usage->role() !== AiModelRole::Vision ? [$usage->role(), AiModelRole::Vision] : [$usage->role()];
    }

    /** @return array<string, AiUsage> */
    public function all(): array
    {
        return $this->usages;
    }
}
