<?php

namespace App\Services\Payout;

use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Services\Model\ReferenceNumberGenerator;
use Illuminate\Support\Facades\DB;

/**
 * P349.03 (TCK-4023 ; ADR-0158, point 5) — un encaissement de bail annulé APRÈS avoir été versé au bailleur : sa part nette
 * se reprend sur le reversement suivant ({@see PayoutClawbacks}).
 *
 * Le reversement versé garde sa pièce, et une pièce ne sort qu'une fois (index unique du pivot) : l'échéance, de nouveau
 * due, ne pourrait plus être reversée au vrai règlement. L'encaissement annulé part donc sur une ligne à lui, annulée, que
 * le reversement et la reprise désignent désormais ; l'échéance d'origine garde son identité, ses liens et ses relances.
 * Le relevé du mois versé ne change pas : il lit la copie du pivot, quel que soit le statut de la pièce (TCK-2151).
 *
 * Toujours DANS la transaction de l'annulation, l'échéance et son reversement déjà sous verrou.
 */
final class EncaissementDejaVerse
{
    /** La marque, dans `metadata`, de la ligne qui garde un encaissement annulé : l'échéance d'origine. */
    public const MARQUE = 'encaissement_annule_de';

    /** Tout ce qui, sur l'échéance, décrit la pénalité. */
    private const PENALITE = [
        'late_fee_amount', 'late_fee_applied_at', 'late_fee_paid_at', 'late_fee_refund_amount',
        'late_fee_payout_id', 'late_fee_payout_amount', 'late_fee_payout_commission_rate', 'late_fee_payout_commission_amount',
        'late_fee_commission_rate_at_payment', 'late_fee_platform_payout_id',
        'late_fee_bank_reconciled_at', 'late_fee_bank_statement_line_id',
    ];

    public function __construct(private readonly PayoutClawbacks $clawbacks) {}

    /** L'échéance porte encore son règlement : elle le perd juste après, chez l'appelant. */
    public function reprendreLeLoyer(LeasePayment $echeance): LeasePayment
    {
        $archive = $this->archiver($echeance, self::PENALITE);
        DB::table('payout_lease_payment')->where('lease_payment_id', $echeance->getKey())->update(['lease_payment_id' => $archive->getKey()]);
        $this->clawbacks->recordRefund($archive, (float) $archive->amount, now(), rembourse: false);

        return $archive;
    }

    /**
     * P349.04 — la pénalité seule : son archive garde sa copie figée ({@see PayoutCalculator::whereLateFeeSettled()} la
     * relit pour le mois versé), et l'appelant la retire de l'échéance.
     */
    public function reprendreLaPenalite(LeasePayment $echeance): LeasePayment
    {
        $archive = $this->archiver($echeance, ['paid_at', 'payment_method', 'collector_id'], [
            'payment_type' => LeasePaymentType::Penalty,
            'amount' => $echeance->late_fee_amount,
        ]);
        $this->clawbacks->recordLateFeeRefund($archive, (float) $archive->late_fee_amount, now(), rembourse: false);

        return $archive;
    }

    /** @return array<string, null> ce que l'échéance perd avec le reversement de sa pénalité */
    public static function sansReversementDeLaPenalite(): array
    {
        return array_fill_keys(['late_fee_payout_id', 'late_fee_payout_amount', 'late_fee_payout_commission_rate', 'late_fee_payout_commission_amount'], null);
    }

    /**
     * @param  list<string>  $sans
     * @param  array<string, mixed>  $avec
     */
    private function archiver(LeasePayment $echeance, array $sans, array $avec = []): LeasePayment
    {
        $archive = $echeance->replicate([...$sans, 'platform_payout_id', 'bank_reconciled_at', 'bank_statement_line_id', 'transaction_id', 'marked_paid_at']);
        $archive->forceFill([
            'status' => PaymentStatus::Cancelled,
            'reference_number' => ReferenceNumberGenerator::leasePayment(),
            'metadata' => [self::MARQUE => (int) $echeance->getKey()],
            ...$avec,
        ]);
        // Ni avis, ni taux refigés, ni ligne de journal : l'annulation écrit la sienne sur l'échéance.
        $archive->saveQuietly();

        return $archive;
    }
}
