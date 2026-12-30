<?php

namespace App\Events\Payments;

use App\Services\Payout\PayoutClawbacks;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * P346.05 (TCK-4014 ; ADR-0039, amendement du 2026-10-24, point 2.8) — une reprise au bailleur vient de naître, quel que
 * soit le chemin du remboursement. Émis là où elle s'écrit ({@see PayoutClawbacks}) : un webhook rejoué n'en écrit pas,
 * et n'avertit donc personne. Distribué après la validation de la transaction.
 */
class PayoutClawbackRecorded implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(public readonly int $clawbackId) {}
}
