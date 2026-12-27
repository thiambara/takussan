<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Services\Payments\InvoiceRefundNote;
use Illuminate\Database\Eloquent\Builder;

/**
 * P355.01 et P355.04 (TCK-4053 ; ADR-0039, dernier amendement du 2026-12-26) — les factures d'un bail dont la somme réglée
 * revient au BAILLEUR : l'indemnité de départ anticipé, au taux de commission du bail, et la part retenue sur la caution,
 * sans commission.
 *
 * La marque `invoices.landlord_share` s'écrit au règlement, jamais après coup : une facture réglée avant la mise en service
 * n'en a pas, n'entre dans aucun calcul, et se lit par {@see self::dAvant()}.
 */
final class FacturesDuBailleur
{
    public const INDEMNITE = 'exit_penalty';

    public const RETENUE = 'deposit_retention';

    /** Ce qui reste d'une facture après un remboursement du fournisseur ({@see InvoiceRefundNote}). */
    private const GARDE_SQL = "invoices.total_amount - COALESCE((invoices.metadata->'gateway'->'refund'->>'amount')::numeric, 0)";

    /** La part du bailleur, `null` pour toute autre facture. */
    public static function nature(Invoice $facture): ?string
    {
        if ($facture->invoiceable_type !== Lease::class || $facture->kind === InvoiceKind::CreditNote || ! $facture->exists) {
            return null;
        }
        if (Lease::withTrashed()->whereKey($facture->invoiceable_id)->where('early_termination_invoice_id', $facture->getKey())->exists()) {
            return self::INDEMNITE;
        }

        return self::restitutions()->where('metadata->invoice_id', $facture->getKey())->exists() ? self::RETENUE : null;
    }

    /** À l'enregistrement d'une facture : réglée, elle prend sa marque ; remise à payer, elle la perd. */
    public static function marquer(Invoice $facture): void
    {
        if (! $facture->isDirty('status')) {
            return;
        }
        $nature = $facture->status === InvoiceStatus::Paid ? ($facture->landlord_share ?? self::nature($facture)) : null;
        $facture->landlord_share = $nature;
        $facture->agency_commission_rate_at_payment = $nature === self::INDEMNITE
            ? ($facture->agency_commission_rate_at_payment ?? Agency::query()->whereKey($facture->agency_id)->value('commission_rate'))
            : null;
    }

    /** Ce que le bailleur en reçoit avant commission. */
    public static function gardee(Invoice $facture): float
    {
        return max(0.0, (float) $facture->total_amount - (InvoiceRefundNote::of($facture->metadata)['amount'] ?? 0.0));
    }

    /**
     * Les factures réglées qui reviennent au bailleur, jointes à leur bail (`leases`) ; une facture entièrement remboursée
     * n'y est plus, sauf si un reversement l'a prise : le relevé du mois versé la lit par sa copie.
     *
     * @return Builder<Invoice>
     */
    public static function reglees(?string $nature = null): Builder
    {
        return Invoice::query()
            ->select('invoices.*')
            ->join('leases', 'leases.id', '=', 'invoices.invoiceable_id')
            ->where('invoices.invoiceable_type', Lease::class)
            ->where('invoices.status', InvoiceStatus::Paid->value)
            ->whereNotNull('invoices.paid_at')
            ->when($nature !== null, fn (Builder $q) => $q->where('invoices.landlord_share', $nature), fn (Builder $q) => $q->whereNotNull('invoices.landlord_share'))
            ->where(fn (Builder $q) => $q->whereNotNull('invoices.landlord_payout_id')->orWhereRaw(self::GARDE_SQL.' > 0'));
    }

    /**
     * Sans les factures payées en ligne à la plateforme (TCK-2064) : l'agence n'a pas reçu cet argent.
     *
     * @param  Builder<Invoice>  $query
     * @return Builder<Invoice>
     */
    public static function horsPlateforme(Builder $query): Builder
    {
        // La lecture SQL de qui a encaissé ne dépend que de `metadata` : celle d'une échéance vaut pour une facture.
        return (new LeasePayment)->scopeWhereNotSettledByPlatform($query);
    }

    /**
     * Les factures réglées AVANT la mise en service : aucune ne se reverse d'office, le porteur décide
     * (`payouts:list-landlord-invoices`).
     *
     * @return Builder<Invoice>
     */
    public static function dAvant(): Builder
    {
        return Invoice::query()
            ->select('invoices.*')
            ->join('leases', 'leases.id', '=', 'invoices.invoiceable_id')
            ->where('invoices.invoiceable_type', Lease::class)
            ->where('invoices.status', InvoiceStatus::Paid->value)
            ->where('invoices.kind', InvoiceKind::Invoice->value)
            ->whereNull('invoices.landlord_share')
            ->where(fn (Builder $q) => $q->whereColumn('leases.early_termination_invoice_id', 'invoices.id')
                ->orWhereIn('invoices.id', self::restitutions()->whereNotNull('metadata->invoice_id')->selectRaw("(metadata->>'invoice_id')::bigint")))
            ->orderBy('invoices.id');
    }

    /** Les restitutions de caution, hors remboursements constatés (TCK-2052) : elles portent la facture de leur retenue. */
    private static function restitutions(): Builder
    {
        return Payout::query()->where('payee_role', PayeeRole::Tenant->value)->whereNull('refunded_payment_id');
    }
}
