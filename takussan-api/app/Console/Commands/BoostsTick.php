<?php

namespace App\Console\Commands;

use App\Services\Boost\BoostLifecycle;
use App\Services\Boost\BoostStatsRecorder;
use App\Services\Boost\SpotlightPurchaseService;
use App\Services\Credits\CreditExpiryNotifier;
use App\Services\Credits\CreditLedger;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Console\Command;

/**
 * TCK-633 lot F (ADR-0061 §9) — toutes les 5 minutes. Chaque étape est idempotente par
 * construction (transitions réclamées par `UPDATE … WHERE`, lots expirés soldés à zéro, préavis
 * marqué) : un tick rejoué, ou deux ticks qui se chevauchent malgré `withoutOverlapping()`, ne
 * produisent rien de plus.
 *
 * P282.08 (TCK-3500) — chaque étape est isolée : celle qui lève est rapportée, les suivantes se jouent, et la commande
 * sort en échec.
 */
class BoostsTick extends Command
{
    protected $signature = 'boosts:tick';

    protected $description = 'Clôt les boosts échus, réconcilie, expire les lots de crédits et envoie les préavis (ADR-0061 §9).';

    public function handle(BoostLifecycle $lifecycle, CreditLedger $ledger, CreditExpiryNotifier $notifier, BoostStatsRecorder $stats, SpotlightPurchaseService $spotlights): int
    {
        $echecs = new EchecsIsoles;
        $counts = [];
        foreach ([
            'ended' => fn (): int => $lifecycle->endExpired(),
            'reconciled' => fn (): int => $lifecycle->reconcileAll(),
            'expired_lots' => fn (): int => $ledger->expireDue(),
            'notices' => fn (): int => $notifier->sendNotices(),
            'stats_rows' => fn (): int => $stats->flush(),
            // TCK-2525 — les places achetées d'une agence passée hors du site par une écriture de masse.
            'released_spotlights' => fn (): int => $spotlights->releaseForInactiveAgencies(),
        ] as $step => $run) {
            $done = $echecs->isoler(['boosts_step' => $step], function () use ($step, $run, &$counts): void {
                $counts[] = "{$step}={$run()}";
            });
            if (! $done) {
                $counts[] = "{$step}=failed";
            }
        }

        $this->info('boosts:tick '.implode(' ', $counts));

        return $echecs->nombre() === 0 ? self::SUCCESS : self::FAILURE;
    }
}
