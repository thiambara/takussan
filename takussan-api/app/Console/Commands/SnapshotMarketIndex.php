<?php

namespace App\Console\Commands;

use App\Services\Market\IndiceDesPrix;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

/**
 * TCK-3031 (ADR-0141 § 3) — fige un mois de l'indice Takussan des prix demandés.
 *
 * Sans option, le mois PRÉCÉDENT (heure de Dakar) : planifiée du 1ᵉʳ au 3 de chaque mois. Idempotente :
 * un mois qui a déjà une case, de quelque version de méthode que ce soit, n'est pas recalculé, rien n'est
 * réécrit ({@see IndiceDesPrix::figer()}). Le mois en cours et les mois futurs sont refusés : figer
 * un mois inachevé l'empêcherait de l'être jamais en entier.
 *
 * Après le 3 du mois suivant (TCK-3220), l'échantillon n'est plus celui du mois, et un instantané ne se
 * réécrit jamais : la commande avertit et n'écrit rien sans `--late`.
 */
class SnapshotMarketIndex extends Command
{
    protected $signature = 'market-index:snapshot
        {--period= : Mois à figer, AAAA-MM (défaut : le mois précédent)}
        {--late : Figer après le 3 du mois suivant, sur un échantillon reconstitué de l\'état du jour}';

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

        $mois = $periode->format('Y-m');
        if (IndiceDesPrix::estTardif($periode) && ! IndiceDesPrix::estFige($periode)) {
            $this->warn("{$mois} : l'échantillon est reconstitué de l'état du jour, il n'est plus celui du mois (annonces republiées ou retirées depuis).");
            if (! $this->option('late')) {
                $this->error('Rien n\'est figé. Un instantané ne se réécrit jamais ; pour figer quand même : --late.');

                return self::INVALID;
            }
        }

        $resultat = $indice->figer($periode);

        if ($resultat['figee']) {
            $this->info("{$mois} est déjà figé : rien n'est réécrit.");
        } else {
            $this->info("{$mois} : {$resultat['ecrites']} case(s) écrite(s), dont {$resultat['publiees']} publiée(s).");
        }

        return self::SUCCESS;
    }
}
