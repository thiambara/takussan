<?php

namespace App\Services\Invoice;

use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\User;
use App\Services\Model\InvoiceService;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payments\EncaissementSaisi;
use App\Services\Payments\InvoiceRefundNote;
use App\Services\Payments\PaymentGatewayService;

/**
 * TCK-3011 (ADR-0139) — les gestes d'une facture : pour chacun, « possible MAINTENANT pour ce lecteur »,
 * policy ET état compris. `InvoiceResource::forViewer` en tire `abilities` ; la fiche
 * (`InvoiceDetailDialog`) n'en recalcule aucun. Elle jugeait le seul statut, sans capacité : le client
 * voyait « Envoyer », « Marquer payée », « Annuler » (403), et « Payer en ligne » s'offrait sur un
 * brouillon, que la passerelle refuse (409 `payment.not_payable`).
 *
 * Les prédicats d'état sont relus par `InvoiceService` sur la ligne VERROUILLÉE ({@see self::envoyable()},
 * {@see self::encaissable()}, {@see self::annulable()}) : une règle d'état, une définition. Le paiement en
 * ligne lit celui de la passerelle, qui le rejuge sous son propre verrou
 * ({@see PaymentGatewayService::isPayable()}).
 *
 * Le « qui » reste celui d'`InvoicePolicy` (`send`, `markPaid`, `cancel`, et `pay`, que juge aussi
 * `PaymentGatewayController::initiate`) ; ce module les compose avec l'état.
 */
final class GestesDeLaFacture
{
    /** Les clés d'`abilities`, dans leur ordre de service. */
    public const GESTES = ['send', 'mark_paid', 'cancel', 'pay', 'refund_duplicate', 'credit', 'reopen'];

    /** @return array<string, bool> une clé par {@see self::GESTES} */
    public function pour(User $lecteur, Invoice $facture): array
    {
        return [
            'send' => self::envoyable($facture) && $lecteur->can('send', $facture),
            'mark_paid' => self::encaissable($facture) && $lecteur->can('markPaid', $facture),
            'cancel' => self::annulable($facture) && ! self::tientUnPreavis($facture) && $lecteur->can('cancel', $facture),
            'pay' => app(PaymentGatewayService::class)->isPayable($facture) && $lecteur->can('pay', $facture),
            // TCK-3742 (P320.02) — « Doublon remboursé », pour ce que l'agence a encaissé.
            'refund_duplicate' => DuplicatePayments::anyRefundPending($facture->metadata, false) && $lecteur->can('refundDuplicate', $facture),
            // TCK-3748 (P320.04) — « Émettre un avoir », le droit d'annuler une facture émise, qui passe aussi par un avoir.
            'credit' => self::creditable($facture) && $lecteur->can('cancel', $facture),
            // P349.05 — « Remettre à payer » ; offert même rapprochée de la banque : le refus dit quoi défaire d'abord.
            'reopen' => self::rouvrable($facture) && $lecteur->can('reopen', $facture),
        ];
    }

    /** Envoyer : un brouillon (`invoice.not_draft_send`) ; l'émission lui attribue son numéro. */
    public static function envoyable(Invoice $facture): bool
    {
        return $facture->status === InvoiceStatus::Draft;
    }

    /** Marquer payée : émise, échue, ou un brouillon, que le règlement émet (`invoice.cannot_mark_paid`). */
    public static function encaissable(Invoice $facture): bool
    {
        return in_array($facture->status, [InvoiceStatus::Draft, InvoiceStatus::Sent, InvoiceStatus::Overdue], true);
    }

    /**
     * Annuler : tout sauf une facture payée, annulée ou nulle (`invoice.cannot_cancel`) ; une facture émise
     * s'annule par un avoir ({@see InvoiceService::cancel()}).
     */
    public static function annulable(Invoice $facture): bool
    {
        return ! in_array($facture->status, [InvoiceStatus::Paid, InvoiceStatus::Cancelled, InvoiceStatus::Void], true);
    }

    /**
     * P355.02 (`invoice.exit_penalty_in_notice`) — l'indemnité d'un préavis en cours ne s'annule pas ici : le bail ne se
     * clôturait plus jamais. On y renonce depuis la fiche du bail.
     */
    public static function tientUnPreavis(Invoice $facture): bool
    {
        return $facture->invoiceable_type === Lease::class
            && Lease::query()->whereKey($facture->invoiceable_id)->where('status', LeaseStatus::Terminating->value)
                ->where('early_termination_invoice_id', $facture->getKey())->exists();
    }

    /**
     * Émettre un avoir (`invoice.cannot_credit`) : une facture payée que le fournisseur a ENTIÈREMENT
     * remboursée et qui n'a pas d'avoir ; il reprend tout son montant (ADR-0039 § 7).
     */
    public static function creditable(Invoice $facture): bool
    {
        $rendu = InvoiceRefundNote::of($facture->metadata)['amount'] ?? 0.0;

        return $rendu > 0 && $rendu >= (float) $facture->total_amount && self::payeeSansAvoir($facture);
    }

    /** Remettre à payer (`invoice.cannot_reopen`, `invoice.reopen_settled_online`) : payée à la main, sans avoir. */
    public static function rouvrable(Invoice $facture): bool
    {
        return self::payeeSansAvoir($facture) && EncaissementSaisi::aLaMain($facture);
    }

    public static function payeeSansAvoir(Invoice $facture): bool
    {
        return $facture->status === InvoiceStatus::Paid
            && $facture->kind !== InvoiceKind::CreditNote
            && ! $facture->creditNotes()->exists();
    }
}
