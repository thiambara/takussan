<?php

namespace App\Services\Ai;

use App\Models\Enums\AiModelRole;

/**
 * P274.03 (ADR-0076, amendement du 2026-12-23) — le temps que la chaîne d'un rôle laisse à CHAQUE maillon, selon le nombre
 * de maillons joués. Chaque agent partage le budget de son travail entre eux : c'est lui qui répond, jamais une formule
 * recopiée ici. La console l'affiche ; elle n'en tire aucune borne.
 */
final class AiLinkTimeouts
{
    /** La chaîne la plus longue que la console accepte (`UpdateAiRoleRequest`). */
    public const MAX_LINKS = 5;

    public function __construct(private readonly AiUsageRegistry $registry) {}

    /**
     * De un à cinq maillons, le délai du plus pressé des usages qui jouent ce rôle ; vide si aucun ne le joue.
     *
     * @return list<int>
     */
    public function forRole(AiModelRole $role): array
    {
        $usages = array_filter($this->registry->all(), fn (AiUsage $usage): bool => in_array($role, $this->registry->rolesOf($usage), true));

        return $usages === [] ? [] : array_map(
            fn (int $links): int => min(array_map(fn (AiUsage $usage): int => $this->ofUsage($usage, $links), $usages)),
            range(1, self::MAX_LINKS),
        );
    }

    private function ofUsage(AiUsage $usage, int $links): int
    {
        return match (true) {
            $usage instanceof EmbeddingUsage => AiGateway::EMBEDDING_TIMEOUT_SECONDS,
            $usage instanceof TranscriptionUsage => AiGateway::transcriptionTimeout($links),
            default => app($usage->agentClass())->configure('', null, $links)->timeout(),
        };
    }
}
