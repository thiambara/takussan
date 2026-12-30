<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Models\BankStatementLine;
use App\Models\Enums\LeasePaymentType;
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
 * P349.01 (TCK-4021 ; ADR-0158, points 1 à 5) — un encaissement de bail saisi à la main par erreur s'annule : l'échéance
 * redevient due, sans date ni moyen, et quitte les comptes de sa date. Ce n'est pas un remboursement : aucun argent n'est
 * sorti, aucun reversement n'est constaté. Le journal garde ce que la ligne perd.
 */
class AnnulationDEncaissement
{
    public function __construct(
        private readonly AvisAuxPartiesDuBail $avis,
        private readonly EncaissementDejaVerse $dejaVerse,
        private readonly EncaissementDuBailleur $duBailleur,
    ) {}

    public function annuler(LeasePayment $echeance, User $par, string $motif): LeasePayment
    {
        [$annulee, $avant] = DB::transaction(function () use ($echeance, $par, $motif): array {
            // Le bail d'abord, comme la restitution de la caution : l'une des deux seulement passe.
            $bail = Lease::query()->whereKey($echeance->lease_id)->lock('for no key update')->firstOrFail();
            $locked = LeasePayment::query()->whereKey($echeance->getKey())->lockForUpdate()->firstOrFail();
            $this->refuserSiAutreChoseEnDepend($locked, $bail);
            // P349.03 — déjà versé au bailleur : sa part nette se reprend sur le reversement suivant.
            $reversement = EncaissementSaisi::reversementPorteur($locked);
            $archive = $reversement !== null ? $this->dejaVerse->reprendreLeLoyer($locked) : null;

            $avant = [
                'amount' => (float) $locked->amount,
                'currency' => $locked->currency?->value,
                'paid_at' => $locked->paid_at?->toIso8601String(),
                'payment_method' => $locked->payment_method?->value,
                'transaction_id' => $locked->transaction_id,
                'recorded_by_id' => EncaissementSaisi::auteurId($locked),
                'announced' => $locked->marked_paid_at !== null,
                ...($locked->received_by_landlord ? ['received_by_landlord' => true] : []),
                ...($archive !== null ? ['payout_id' => $reversement->id, 'archive_payment_id' => $archive->id] : []),
            ];

            // P351.01 (ADR-0159, point 3) — reçu par le bailleur : sa commission tombe, ou lui est rendue.
            if ($locked->received_by_landlord) {
                $this->duBailleur->ajusterLaCommission($locked, annule: true);
            }

            $locked->annulationDEncaissement = true;
            $locked->forceFill([
                // `late` est l'état d'une échéance à qui une pénalité a été appliquée ; sinon son retard se lit de sa date.
                // TCK-4062 — une part du prix d'une vente est née de sa saisie : rien ne l'attendait, elle s'annule.
                'status' => match (true) {
                    $locked->payment_type === LeasePaymentType::SalePrice => PaymentStatus::Cancelled,
                    $locked->late_fee_applied_at !== null => PaymentStatus::Late,
                    default => PaymentStatus::Pending,
                },
                'paid_at' => null,
                'marked_paid_at' => null,
                'payment_method' => null,
                'transaction_id' => null,
                'collector_id' => null,
                'received_by_landlord' => false,
                // Les taux figés étaient ceux de ce règlement : ils se figeront au vrai.
                'platform_fee_pct_at_payment' => null,
                'platform_fee_cap_at_payment' => null,
                'agency_commission_rate_at_payment' => null,
                'metadata' => EncaissementSaisi::metadonneesSansReglement($locked),
            ])->save();
            BankStatementLine::libererLesPropositionsSur($locked);
            EncaissementSaisi::neLIgnorePlus($locked);

            activity('LeasePayment')
                ->causedBy($par)
                ->performedOn($locked)
                ->withProperties(['reason' => $motif] + $avant)
                ->event('lease_payment_annulled')
                ->log('lease_payment_annulled');

            return [$locked, $avant];
        });

        // Après le COMMIT, et à ceux seulement qui avaient reçu l'avis de l'encaissement : `mark-paid` l'envoie, une ligne
        // saisie déjà payée n'en envoie aucun.
        // P351.09 (ADR-0158, amendement du 2026-12-26) — le bailleur auteur de la saisie l'apprend quand un autre l'annule, même
        // sans premier avis ; jamais de son propre geste.
        $params = [
            'amount' => NotificationRenderer::money($avant['amount'], $annulee->currency),
            'paid_at' => $avant['paid_at'] !== null ? substr($avant['paid_at'], 0, 10) : null,
            'due_date' => $annulee->due_date?->toDateString(),
        ];
        $bailleurId = (int) $annulee->loadMissing('lease')->lease?->landlord_id;
        if ($avant['announced']) {
            $auBailleur = $bailleurId === $par->id && $avant['recorded_by_id'] === $bailleurId ? null : NotificationCode::LeasePaymentAnnulledLandlord;
            rescue(fn () => $this->avis->envoyer($annulee, NotificationCode::LeasePaymentAnnulled, $auBailleur, $params));
        } elseif ($avant['recorded_by_id'] === $bailleurId && $bailleurId !== $par->id) {
            rescue(fn () => $this->avis->auBailleur($annulee->lease, NotificationCode::LeasePaymentAnnulledLandlord, $params));
        }

        return $annulee->refresh();
    }

    /** ADR-0158, points 2 et 5 — ce qui a servi d'abord se défait ; chaque refus dit quoi. */
    private function refuserSiAutreChoseEnDepend(LeasePayment $locked, Lease $bail): void
    {
        abort_code_unless($locked->status === PaymentStatus::Paid && $locked->payment_type !== LeasePaymentType::DepositRefund, 422, 'lease_payment.annul_not_paid');
        abort_code_unless(EncaissementSaisi::aLaMain($locked), 422, 'lease_payment.annul_settled_online');
        abort_code_if($locked->bank_reconciled_at !== null, 422, 'lease_payment.annul_reconciled');
        abort_code_if(
            in_array($locked->payment_type, [LeasePaymentType::Deposit, LeasePaymentType::SalePrice], true) && ((float) $bail->deposit_refunded_amount > 0 || $bail->payments()
                ->where('payment_type', LeasePaymentType::DepositRefund->value)
                ->where('status', '!=', PaymentStatus::Cancelled->value)
                ->exists()),
            422,
            'lease_payment.annul_deposit_refunded',
        );
        $reversement = EncaissementSaisi::reversementPorteur($locked);
        abort_code_if($reversement !== null && $reversement->status !== PayoutStatus::Completed, 422, 'lease_payment.annul_in_payout', ['reference' => (string) $reversement?->reference_number]);
    }
}
