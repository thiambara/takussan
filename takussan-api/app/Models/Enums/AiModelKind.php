<?php

namespace App\Models\Enums;

/**
 * P274.08 (ADR-0085, amendement du 2026-12-23) — ce que fait un modèle : il ne se teste, ne s'affecte et ne se force que pour
 * cela. Le fournisseur ne suffit pas à le dire : un même fournisseur peut transcrire et écrire ({@see AiModelRole::kind()}).
 */
enum AiModelKind: string
{
    case Text = 'text';
    case Transcription = 'transcription';
    case Embedding = 'embedding';
}
