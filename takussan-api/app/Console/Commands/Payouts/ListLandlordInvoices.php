<?php

namespace App\Console\Commands\Payouts;

use App\Models\Invoice;
use App\Services\Payout\FacturesDuBailleur;
use Illuminate\Console\Command;

/**
 * P355.01 et P355.04 (TCK-4053 ; ADR-0039, dernier amendement du 2026-12-26) — les indemnités de départ et les retenues sur
 * caution réglées AVANT la mise en service : elles ne se reversent pas d'office, une personne décide. La commande lit
 * seulement, et n'affiche aucun nom.
 */
class ListLandlordInvoices extends Command
{
    protected $signature = 'payouts:list-landlord-invoices';

    protected $description = 'Liste, sans rien écrire, les indemnités de départ et retenues sur caution réglées avant leur reversement au bailleur.';

    public function handle(): int
    {
        $lignes = FacturesDuBailleur::dAvant()->with('invoiceable')->get()->map(fn (Invoice $facture): array => [
            $facture->id,
            FacturesDuBailleur::nature($facture),
            $facture->agency_id,
            $facture->invoiceable?->reference_number ?? '#'.$facture->invoiceable_id,
            $facture->paid_at?->toDateString() ?? '—',
            (float) $facture->total_amount,
            $facture->currency?->value,
        ]);

        $this->table(['facture', 'nature', 'agence', 'bail', 'payee_le', 'montant', 'devise'], $lignes);
        $this->info($lignes->count().' facture(s) à examiner.');

        return self::SUCCESS;
    }
}
