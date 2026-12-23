<?php

namespace App\Exceptions;

use App\Jobs\SendAdminAlert;
use RuntimeException;

/**
 * TCK-3034 — levée par {@see SendAdminAlert} APRÈS avoir tenté tous ses envois, pour que la file le relance.
 *
 * Un message sans donnée : l'exception d'origine d'un envoi (une `ConnectionException` recopie l'URL du webhook,
 * qui porte le secret du canal ; un refus SMTP recopie l'adresse) finirait dans `failed_jobs.exception` et dans le
 * journal du worker. Le détail sûr de chaque échec est dans `alert_deliveries.error_code`.
 */
class AlertDeliveryFailed extends RuntimeException
{
    public function __construct(int $ruleId, int $failed)
    {
        parent::__construct("Alert rule {$ruleId}: {$failed} delivery(ies) failed");
    }
}
