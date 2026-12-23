<?php

namespace App\Services\Ai\Exceptions;

use App\Services\Ai\AiMoney;
use RuntimeException;
use Throwable;

/**
 * P274.01 (ADR-0076, amendement du 2026-12-23) — un usage qui n'a pas pu être évalué. Ce n'est pas un verdict : l'usage
 * est nommé dans `report.not_evaluated`, jamais compté sous la référence. Le code est celui que lit la console.
 *
 * P274.02 — elle porte aussi ce que l'usage a déjà coûté : des cas payés avant l'interruption restent payés.
 */
final class EvaluationInterrupted extends RuntimeException
{
    /** Le coupe-circuit de l'usage est posé : rien n'est joué, ou plus rien. */
    public const USAGE_DISABLED = 'ai.evaluation_usage_disabled';

    public function __construct(public readonly string $usageKey, string $code, ?Throwable $previous = null, public readonly string $costUsd = AiMoney::ZERO)
    {
        parent::__construct($code, 0, $previous);
    }

    /** La passerelle a refusé (coupure, données) : rien n'a échoué. Faux : une erreur inattendue du fournisseur ou du code. */
    public function isRefusal(): bool
    {
        return $this->getPrevious() === null || $this->getPrevious() instanceof AiRefused;
    }
}
