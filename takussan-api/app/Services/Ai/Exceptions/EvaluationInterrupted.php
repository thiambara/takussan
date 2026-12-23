<?php

namespace App\Services\Ai\Exceptions;

use RuntimeException;
use Throwable;

/**
 * P274.01 (ADR-0076, amendement du 2026-12-23) — un usage qui n'a pas pu être évalué. Ce n'est pas un verdict : l'usage
 * est nommé dans `report.not_evaluated`, jamais compté sous la référence. Le code est celui que lit la console.
 */
final class EvaluationInterrupted extends RuntimeException
{
    /** Le coupe-circuit de l'usage est posé : rien n'est joué, ou plus rien. */
    public const USAGE_DISABLED = 'ai.evaluation_usage_disabled';

    public function __construct(public readonly string $usageKey, string $code, ?Throwable $previous = null)
    {
        parent::__construct($code, 0, $previous);
    }
}
