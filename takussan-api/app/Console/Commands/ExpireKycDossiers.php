<?php

namespace App\Console\Commands;

use App\Services\Kyc\KycExpiryService;
use Illuminate\Console\Command;

/**
 * TCK-601 (C) — remet à `pending` le dossier KYC d'une agence le jour de son échéance, puis relance
 * les admins de celles qui en approchent (J-30, J-7). Quotidien, idempotent : une relance déjà envoyée est
 * mémorisée sur le dossier. Sort en échec si un dossier ou un avis a échoué (TCK-3348).
 */
class ExpireKycDossiers extends Command
{
    protected $signature = 'kyc:expire-dossiers';

    protected $description = 'Fait expirer les dossiers KYC d\'agence arrivés à échéance, puis relance ceux qui en approchent.';

    public function handle(KycExpiryService $service): int
    {
        $counts = $service->run();
        $this->info("Relancés : {$counts['reminded']} ; expirés : {$counts['expired']} ; en échec : {$counts['failed']}.");

        return $counts['failed'] > 0 ? self::FAILURE : self::SUCCESS;
    }
}
