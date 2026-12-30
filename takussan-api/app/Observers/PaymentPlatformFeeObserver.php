<?php

namespace App\Observers;

use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Services\Billing\QuotaResolver;

/**
 * TCK-223 — Freeze the platform commission rate (`platform_fee_pct_at_payment`)
 * at the moment a payment becomes `paid`. Once frozen the column is never
 * recomputed, so subsequent plan / override changes don't retroactively
 * alter the net owed to the agency.
 *
 * Single observer wired on both BookingPayment and LeasePayment — the only
 * difference between the two is the agency lookup path (booking → property
 * vs lease).
 *
 * P283.02 (ADR-0039, amendement du 2026-12-24, point 1) — l'observateur fige de même le taux de
 * commission de l'agence, y compris quand le bail porte le sien : c'est `PayoutCalculator` qui donne
 * la priorité au bail. La pénalité de retard a sa propre date de règlement, donc son propre taux.
 */
class PaymentPlatformFeeObserver
{
    public function __construct(private readonly QuotaResolver $quota) {}

    public function saving(BookingPayment|LeasePayment|Invoice $payment): void
    {
        if ($payment instanceof Invoice) {
            $this->freezeOnInvoice($payment);

            return;
        }

        $this->freezeAgencyCommissionRate($payment);

        // Idempotent: only stamp the fee once. After it's set, even a status
        // bounce (paid → refunded → paid via a new entry) shouldn't churn the
        // historical capture.
        if ($payment->platform_fee_pct_at_payment !== null) {
            return;
        }

        if (! $this->isTransitioningToPaid($payment)) {
            return;
        }

        $agencyId = $this->resolveAgencyId($payment);
        if ($agencyId === null) {
            return;
        }

        // TCK-4098 — le plafond se fige avec le taux : un plafond changé ensuite ne retouche aucun paiement.
        $terms = $this->quota->platformFeeTermsForAgency($agencyId, $payment->currency);
        $payment->platform_fee_pct_at_payment = $terms['pct'];
        $payment->platform_fee_cap_at_payment = $terms['cap'];
    }

    /**
     * TCK-4098 — une facture prend au règlement le taux et le plafond de son agence, comme un loyer ; remise à payer
     * (ADR-0158), elle les perd : ils se figeront au vrai règlement.
     */
    private function freezeOnInvoice(Invoice $invoice): void
    {
        if (! $invoice->isDirty('status')) {
            return;
        }
        if (in_array($invoice->status, [InvoiceStatus::Draft, InvoiceStatus::Sent, InvoiceStatus::Overdue], true)) {
            $invoice->platform_fee_pct_at_payment = null;
            $invoice->platform_fee_cap_at_payment = null;

            return;
        }
        if ($invoice->status !== InvoiceStatus::Paid || $invoice->agency_id === null || $invoice->platform_fee_pct_at_payment !== null) {
            return;
        }

        $terms = $this->quota->platformFeeTermsForAgency((int) $invoice->agency_id, $invoice->currency);
        $invoice->platform_fee_pct_at_payment = $terms['pct'];
        $invoice->platform_fee_cap_at_payment = $terms['cap'];
    }

    private function freezeAgencyCommissionRate(BookingPayment|LeasePayment $payment): void
    {
        $columns = [];
        if ($this->isTransitioningToPaid($payment)) {
            $columns[] = 'agency_commission_rate_at_payment';
        }
        if ($payment instanceof LeasePayment && $payment->late_fee_paid_at !== null && $payment->getOriginal('late_fee_paid_at') === null) {
            $columns[] = 'late_fee_commission_rate_at_payment';
        }

        $agencyId = $columns === [] ? null : $this->resolveAgencyId($payment);
        if ($agencyId === null) {
            return;
        }

        // Un taux d'agence laissé vide vaut 0 %, et se fige comme tel.
        $rate = (float) (Agency::withTrashed()->whereKey($agencyId)->value('commission_rate') ?? 0);
        foreach ($columns as $column) {
            $payment->{$column} = $rate;
        }
    }

    private function isTransitioningToPaid(BookingPayment|LeasePayment $payment): bool
    {
        $next = $payment->status instanceof PaymentStatus
            ? $payment->status
            : PaymentStatus::tryFrom((string) $payment->status);

        if ($next !== PaymentStatus::Paid) {
            return false;
        }

        if (! $payment->exists) {
            return true;
        }

        $original = $payment->getOriginal('status');
        $originalEnum = $original instanceof PaymentStatus
            ? $original
            : (is_string($original) ? PaymentStatus::tryFrom($original) : null);

        return $originalEnum !== PaymentStatus::Paid;
    }

    private function resolveAgencyId(BookingPayment|LeasePayment $payment): ?int
    {
        if ($payment instanceof BookingPayment) {
            $booking = $payment->booking()->first(['id', 'agency_id', 'property_id']);

            return $booking?->agency_id ?? $booking?->property()->value('agency_id');
        }

        $lease = $payment->lease()->first(['id', 'agency_id']);

        return $lease?->agency_id;
    }
}
