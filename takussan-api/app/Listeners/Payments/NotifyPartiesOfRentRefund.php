<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Events\Payments\LeasePaymentRefunded;
use App\Models\LeasePayment;
use App\Services\Lease\AvisAuxPartiesDuBail;
use App\Services\Notifications\NotificationRenderer;

/**
 * TCK-2320 (P39.07, porteur 2026-10-25) — un remboursement du fournisseur avertit le locataire et
 * le bailleur : la quittance déjà partie ne couvre plus la somme rendue. {@see AvisAuxPartiesDuBail}
 * dit par où chacun est joint.
 */
class NotifyPartiesOfRentRefund
{
    public function __construct(private readonly AvisAuxPartiesDuBail $avis) {}

    public function handle(LeasePaymentRefunded $event): void
    {
        $payment = LeasePayment::query()->find($event->leasePaymentId);
        if ($payment === null) {
            return;
        }

        // TCK-2793 — la pénalité payée seule a ses propres textes : ceux du loyer disent « loyer ».
        [$toTenant, $toLandlord] = $event->lateFeeAlone
            ? [NotificationCode::LeasePaymentLateFeeRefunded, NotificationCode::LeasePaymentLateFeeRefundedLandlord]
            : [NotificationCode::LeasePaymentRefunded, NotificationCode::LeasePaymentRefundedLandlord];

        // TCK-4014 (ADR-0039, point 2.8) — l'avis de la reprise dit au bailleur la même chose, avec ce qu'il perd.
        if ($event->clawedBack && $toLandlord === NotificationCode::LeasePaymentRefundedLandlord) {
            $toLandlord = null;
        }

        $this->avis->envoyer($payment, $toTenant, $toLandlord, [
            'amount' => NotificationRenderer::money($event->refundedPart, $payment->currency),
        ] + ($event->lateFeeAlone ? [] : NotificationCode::natureDe($payment->payment_type, $payment->lease?->type)));
    }
}
