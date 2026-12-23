<?php

namespace App\Services\Ai\Exceptions;

use App\Services\Ai\AiMoney;
use RuntimeException;
use Throwable;

/**
 * TCK-2383 — aucun maillon n'a répondu (`ai.providers_unavailable`), ou le rôle n'en a aucun (`ai.role_unassigned`).
 *
 * P274.09 — `costUsd` : ce que `AiGateway::run` a payé en réponses coupées, filtrées ou invalides avant de renoncer. Zéro ailleurs.
 */
final class AiUnavailable extends RuntimeException
{
    public function __construct(string $code, ?Throwable $previous = null, public readonly string $costUsd = AiMoney::ZERO)
    {
        parent::__construct($code, 0, $previous);
    }
}
