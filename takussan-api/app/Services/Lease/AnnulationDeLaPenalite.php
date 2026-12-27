<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Accounting\RematchAfterManualSettlementJob;
use App\Models\BankStatementLine;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\EncaissementSaisi;
use App\Services\Payout\EncaissementDejaVerse;
use App\Services\Payout\EncaissementDuBailleur;
use Illuminate\Support\Facades\DB;

/**
 * P349.04 (TCK-4025 ; ADR-0158, points 3 à 5) — le règlement d'une pénalité saisi à la main par erreur s'annule seul :
 * elle redevient due, le loyer ne bouge pas. Aucun avis : la constater n'en avait envoyé aucun ({@see LateFeeSettlement}).
 */
class AnnulationDeLaPenalite
{
    public function __construct(
        private readonly EncaissementDejaVerse $dejaVerse,
        private readonly EncaissementDuBailleur $duBailleur,
        private readonly AvisAuxPartiesDuBail $avis,
    ) {}

    public function annuler(LeasePayment $echeance, User $par, string $motif): LeasePayment
    {
        [$annulee, $perdu] = DB::transaction(function () use ($echeance, $par, $motif): array {
            // Le bail d'abord, comme la préparation d'un reversement, qui relit la pénalité sous son verrou.
            Lease::query()->whereKey($echeance->lease_id)->lock('for no key update')->firstOrFail();
            $locked = LeasePayment::query()->whereKey($echeance->getKey())->lockForUpdate()->firstOrFail();

            abort_code_if($locked->status === PaymentStatus::Cancelled || $locked->late_fee_paid_at === null, 422, 'lease_payment.annul_late_fee_not_paid');
            abort_code_unless(EncaissementSaisi::penaliteALaMain($locked), 422, 'lease_payment.annul_late_fee_settled_online');
            // Réglée le jour du loyer, elle est arrivée dans le même virement (TCK-833) : le rapprochement du loyer la compte.
            $avecLeLoyer = $this->dansLeVirementDuLoyer($locked);
            abort_code_if($locked->late_fee_bank_reconciled_at !== null || ($avecLeLoyer && $locked->bank_reconciled_at !== null), 422, 'lease_payment.annul_reconciled');
            $reversement = EncaissementSaisi::reversement($locked->late_fee_payout_id);
            abort_code_if($reversement !== null && $reversement->status !== PayoutStatus::Completed, 422, 'lease_payment.annul_in_payout', ['reference' => (string) $reversement?->reference_number]);
            $archive = $reversement !== null ? $this->dejaVerse->reprendreLaPenalite($locked) : null;

            $metadata = is_array($locked->metadata) ? $locked->metadata : [];
            $perdu = [
                'late_fee_amount' => (float) $locked->late_fee_amount,
                'currency' => $locked->currency?->value,
                'paid_at' => $locked->late_fee_paid_at->toIso8601String(),
                'payment_method' => $metadata['late_fee_payment_method'] ?? null,
                'recorded_by_id' => EncaissementSaisi::auteurDeLaPenaliteId($locked),
                ...($locked->late_fee_received_by_landlord ? ['received_by_landlord' => true] : []),
                ...($archive !== null ? ['payout_id' => $reversement->id, 'archive_payment_id' => $archive->id] : []),
            ];
            unset($metadata['late_fee_payment_method']);
            if ($locked->late_fee_received_by_landlord) {
                $this->duBailleur->ajusterLaCommission($locked, penalite: true, annule: true);
            }

            $locked->forceFill([
                'late_fee_paid_at' => null,
                'late_fee_received_by_landlord' => false,
                'late_fee_commission_rate_at_payment' => null,
                'metadata' => $metadata,
                ...EncaissementDejaVerse::sansReversementDeLaPenalite(),
            ])->save();

            BankStatementLine::libererLesPropositionsSur($locked, LeasePayment::PART_LATE_FEE);
            if ($avecLeLoyer) {
                // Le montant attendu du loyer change : ses propositions repartent.
                BankStatementLine::libererLesPropositionsSur($locked);
                RematchAfterManualSettlementJob::pour($locked);
            }

            activity('LeasePayment')
                ->causedBy($par)
                ->performedOn($locked)
                ->withProperties(['reason' => $motif] + $perdu)
                ->event('late_fee_annulled')
                ->log('late_fee_annulled');

            return [$locked->refresh(), $perdu];
        });

        // P351.09 (ADR-0158, amendement du 2026-12-26) — au bailleur auteur de la saisie, quand un autre l'annule.
        $bailleurId = (int) $annulee->loadMissing('lease')->lease?->landlord_id;
        if ($perdu['recorded_by_id'] === $bailleurId && $bailleurId !== $par->id) {
            rescue(fn () => $this->avis->auBailleur($annulee, NotificationCode::LeasePaymentAnnulledLandlord, [
                'amount' => NotificationRenderer::money($perdu['late_fee_amount'], $annulee->currency),
                'paid_at' => substr($perdu['paid_at'], 0, 10),
                'due_date' => $annulee->due_date?->toDateString(),
            ]));
        }

        return $annulee;
    }

    private function dansLeVirementDuLoyer(LeasePayment $echeance): bool
    {
        $sans = (clone $echeance)->forceFill(['late_fee_paid_at' => null]);

        return $sans->expectedBankAmount() !== $echeance->expectedBankAmount();
    }
}
