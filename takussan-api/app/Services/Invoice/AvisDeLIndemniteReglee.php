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

    /** TCK-4090 (P355.08) — le règlement était une erreur de saisie : le bailleur, à qui il avait été annoncé, l'apprend. */
    public function dementir(Invoice $facture, float $montant, ?string $payeLe, ?User $par = null): void
    {
        $facture->loadMissing('invoiceable');
        if ($facture->invoiceable === null || $payeLe === null) {
            return;
        }
        $this->avis->auBailleur($facture->invoiceable, NotificationCode::LeasePaymentAnnulledLandlord, [
            'amount' => NotificationRenderer::money($montant, $facture->currency),
            'paid_at' => substr($payeLe, 0, 10),
            'due_date' => $facture->due_date?->toDateString(),
        ], $par);
    }
}
