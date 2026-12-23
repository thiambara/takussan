<?php

namespace App\Console\Commands;

use App\Services\Market\IndiceDesPrix;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

/**
 * TCK-3031 (ADR-0141 § 3) — fige un mois de l'indice Takussan des prix demandés.
 *
 * Sans option, le mois PRÉCÉDENT (heure de Dakar) : planifiée le 1ᵉʳ de chaque mois. Idempotente :
 * un mois qui a déjà une case pour la version de méthode courante n'est pas recalculé, rien n'est
 * réécrit ({@see IndiceDesPrix::figer()}). Le mois en cours et les mois futurs sont refusés : figer
 * un mois inachevé l'empêcherait de l'être jamais en entier.
 */
class SnapshotMarketIndex extends Command
{
    protected $signature = 'market-index:snapshot {--period= : Mois à figer, AAAA-MM (défaut : le mois précédent)}';

    protected $description = 'Fige les cases de l\'indice des prix demandés pour un mois (ajout seul).';

    public function handle(IndiceDesPrix $indice): int
    {
        $courant = CarbonImmutable::now(IndiceDesPrix::FUSEAU)->startOfMonth();
        $option = $this->option('period');

        if ($option === null || $option === '') {
            $periode = $courant->subMonthNoOverflow();
        } else {
            if (! is_string($option) || preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $option) !== 1) {
                $this->error('Période invalide : AAAA-MM attendu.');

                return self::INVALID;
            }
            $periode = IndiceDesPrix::periode($option);
        }

        if ($periode->greaterThanOrEqualTo($courant)) {
            $this->error("Le mois {$periode->format('Y-m')} n'est pas achevé : il ne se fige pas.");

            return self::INVALID;
        }

        $resultat = $indice->figer($periode);
        $mois = $periode->format('Y-m');

        if ($resultat['figee']) {
            $this->info("{$mois} est déjà figé (méthode ".IndiceDesPrix::METHOD_VERSION.') : rien n\'est réécrit.');
        } else {
            $this->info("{$mois} : {$resultat['ecrites']} case(s) écrite(s), dont {$resultat['publiees']} publiée(s).");
        }

        return self::SUCCESS;
    }
}
