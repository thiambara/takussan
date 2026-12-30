<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Models\BankStatementLine;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Support\Facades\DB;

/**
 * P345.04 (TCK-3989 ; ADR-0039, amendement du 2026-12-26) — l'agence abandonne une échéance de loyer jamais encaissée :
 * elle passe annulée, sans encaissement, et tout lecteur d'une échéance annulée la tient déjà pour close. Un paiement en
 * ligne confirmé ensuite devient un encaissement à rembourser, comme sur toute échéance annulée.
 */
class AbandonDEcheance
{
    public function __construct(
        private readonly PaymentGatewayService $gateway,
        private readonly FilDeLObjet $fil,
        private readonly AvisAuxPartiesDuBail $avis,
    ) {}

    public function abandonner(LeasePayment $echeance, User $par, string $motif): LeasePayment
    {
        $penalite = 0.0;
        $abandonnee = DB::transaction(function () use ($echeance, $par, $motif, &$penalite): LeasePayment {
            $locked = LeasePayment::query()->whereKey($echeance->getKey())->lockForUpdate()->firstOrFail();
            abort_code_unless(GestesDuBail::echeanceAbandonnable($locked), 422, 'lease_payment.cannot_write_off');
            $this->gateway->assertNoOpenCheckout($locked);

            $avant = $locked->status;
            $penalite = $locked->lateFeeOutstanding();
            $locked->update(['status' => PaymentStatus::Cancelled]);
            // Comme une facture annulée (TCK-3461) : la ligne de relevé proposée sur elle redevient libre.
            BankStatementLine::libererLesPropositionsSur($locked);
            $this->fil->clorePourLesEcheances($locked->lease, [$locked]);

            activity('LeasePayment')
                ->causedBy($par)
                ->performedOn($locked)
                ->withProperties([
                    'reason' => $motif,
                    'amount' => (float) $locked->amount,
                    'late_fee_amount' => $penalite,
                    'previous_status' => $avant->value,
                ])
                ->event('lease_payment_written_off')
                ->log('lease_payment_written_off');

            return $locked;
        });

        // Après le COMMIT : un avis qui échoue est rapporté, il ne rend pas l'échéance de nouveau due.
        rescue(fn () => $this->avis->envoyer($abandonnee, NotificationCode::LeasePaymentWrittenOff, NotificationCode::LeasePaymentWrittenOffLandlord, [
            'amount' => NotificationRenderer::money((float) $abandonnee->amount, $abandonnee->currency),
            'due_date' => $abandonnee->due_date?->toDateString(),
            // P355.08 — la pénalité de retard qui s'éteint avec elle.
            ...($penalite > 0 ? ['late_fee' => NotificationRenderer::money($penalite, $abandonnee->currency)] : []),
        ]));

        return $abandonnee;
    }
}
