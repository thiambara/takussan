<?php

namespace App\Models\Enums;

/**
 * TCK-2383 (ADR-0076 §2) — le code demande un RÔLE de modèle, jamais un modèle. L'affectation d'un
 * rôle à une chaîne de modèles se règle dans la console (`ai_role_assignments`), à défaut dans
 * `config/ai.php`.
 */
enum AiModelRole: string
{
    case Extraction = 'extraction';
    case Redaction = 'redaction';
    case Raisonnement = 'raisonnement';
    case Vision = 'vision';
    case Embedding = 'embedding';

    /** TCK-2976 (ADR-0131 § 7) — la transcription d'une note vocale ; aucune chaîne par défaut (`config/ai.php`). */
    case Transcription = 'transcription';

    /** P274.08 — ce que doit faire un modèle pour jouer ce rôle ; `vision` lit une image, mais écrit du texte. */
    public function kind(): AiModelKind
    {
        return match ($this) {
            self::Embedding => AiModelKind::Embedding,
            self::Transcription => AiModelKind::Transcription,
            default => AiModelKind::Text,
        };
    }
}
