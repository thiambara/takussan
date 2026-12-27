<?php

namespace App\Services\Invoice;

use App\Domain\Notifications\NotificationCode;
use App\Models\Invoice;
use App\Models\User;
use App\Services\Lease\AvisAuxPartiesDuBail;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payout\FacturesDuBailleur;

/** P355.01 (ADR-0039) — l'indemnité de départ réglée, à la main ou en ligne : le bailleur, à qui elle revient, l'apprend. */
class AvisDeLIndemniteReglee
{
    public function __construct(private readonly AvisAuxPartiesDuBail $avis) {}

    public function envoyer(Invoice $facture, ?User $par = null): void
    {
        $facture->loadMissing('invoiceable');
        if ($facture->landlord_share !== FacturesDuBailleur::INDEMNITE || $facture->invoiceable === null) {
            return;
        }
        $this->avis->auBailleur($facture->invoiceable, NotificationCode::LeaseExitPenaltyReceivedLandlord, [
            'amount' => NotificationRenderer::money($facture->total_amount, $facture->currency),
        ], $par);
    }
}
