<?php

namespace App\Services\Lease;

use App\Jobs\Accounting\RematchAfterManualSettlementJob;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\AvisDEncaissementDuBailleur;
use App\Services\Payout\EncaissementDuBailleur;
use Illuminate\Support\Facades\DB;

/**
 * TCK-593 — l'agence enregistre une pénalité de retard réglée chez elle.
 *
 * Pose `late_fee_paid_at` et rien d'autre : `status` décrit le LOYER et ne bouge pas (`paid` si le
 * loyer l'est, sinon il reste `late`). La remise — l'abandon d'une pénalité — n'est pas ce geste et
 * n'est pas livrée ici.
 */
class LateFeeSettlement
{
    public function __construct(
        private readonly EncaissementDuBailleur $duBailleur,
        private readonly AvisDEncaissementDuBailleur $avisALAgence,
        private readonly AvisAuxPartiesDuBail $avis,
    ) {}

    /**
     * @param  array{paid_at?: \DateTimeInterface|string|null, payment_method?: ?string, override_open_checkout?: bool, override_reason?: ?string}  $data
     */
    public function markPaid(LeasePayment $payment, User $by, array $data = []): LeasePayment
    {
        $reglee = DB::transaction(function () use ($payment, $by, $data): LeasePayment {
            // Sérialisé sur la ligne : deux enregistrements simultanés ne posent pas deux règlements.
            $locked = LeasePayment::query()->whereKey($payment->getKey())->lockForUpdate()->firstOrFail();

            // VERIF-596 passe 6 (m-h) — une échéance annulée par un renouvellement : rien à régler.
            abort_code_if($locked->status === PaymentStatus::Cancelled, 422, 'lease_payment.cancelled');
            abort_code_unless($locked->lateFeeOutstanding() > 0, 409, 'lease_payment.late_fee_not_due');

            // TCK-593 (vérification adverse, V4) — un checkout ouvert qui INCLUT la pénalité
            // l'encaissera : l'enregistrer réglée à l'agence en même temps la ferait payer deux fois.
            $gateway = app(PaymentGatewayService::class);
            $open = $gateway->openCheckout($locked);
            $overridden = null;
            if ($open !== null && ($locked->metadata['late_fee_included'] ?? false) === true) {
                // Passe 2, M5 — sauf passage outre du personnel, motif à l'appui : le checkout
                // écarté, payé quand même, verra sa part de pénalité marquée en double.
                if (empty($data['override_open_checkout'])) {
                    $gateway->refuseOpenCheckout($locked, $open);
                }
                $overridden = $gateway->supersedeOpenCheckout($locked, (string) ($data['override_reason'] ?? ''));
            }
            // TCK-2778 — de même pour un checkout ouvert de la pénalité SEULE (lien `late_fee`) : il
            // l'encaisserait une seconde fois. Refusé, sauf passage outre ; écarté, payé quand même,
            // il devient un double encaissement signalé (`kind: late_fee`).
            $openAlone = $gateway->openLateFeeAloneCheckout($locked);
            if ($openAlone !== null) {
                if (empty($data['override_open_checkout'])) {
                    $gateway->refuseOpenCheckout($locked, $openAlone);
                }
                $overridden = $gateway->supersedeLateFeeAloneCheckout($locked, (string) ($data['override_reason'] ?? ''));
            }

            $metadata = is_array($locked->metadata) ? $locked->metadata : [];
            if (! empty($data['payment_method'])) {
                // Le moyen de règlement de la PÉNALITÉ : `payment_method` décrit celui du loyer.
                $metadata['late_fee_payment_method'] = $data['payment_method'];
            }

            // P351.01 (ADR-0159, point 1) — saisie par le bailleur, c'est lui qui a reçu la somme.
            $recueParLeBailleur = $locked->lease !== null && EncaissementDuBailleur::recuPar($by, $locked->lease);
            $locked->forceFill([
                'late_fee_paid_at' => $data['paid_at'] ?? now(),
                'late_fee_received_by_landlord' => $recueParLeBailleur,
                'metadata' => $metadata,
            ])->save();
            if ($recueParLeBailleur) {
                $this->duBailleur->retenirLaCommission($locked, penalite: true);
            }

            if ($overridden !== null) {
                $gateway->logCheckoutOverride($locked, $by, $overridden, 'late_fee_mark_paid');
            }

            activity('LeasePayment')
                ->causedBy($by)
                ->performedOn($locked)
                ->withProperties(['late_fee_amount' => (float) $locked->late_fee_amount])
                ->event('late_fee_paid')
                ->log('late_fee_paid');

            // TCK-3463 (P281.07) — réglée le jour du loyer, elle arrive dans le même virement (TCK-833) : le montant
            // attendu change. Le job ne fait rien d'un loyer encore dû.
            RematchAfterManualSettlementJob::pour($locked);

            return $locked;
        });

        // P351.04 (ADR-0159, point 6)
        if ($reglee->late_fee_received_by_landlord) {
            $this->avisALAgence->surLeBail($reglee->lease, (float) $reglee->late_fee_amount, $by->id);
        }
        rescue(fn () => $this->avis->penaliteReglee($reglee, $by));

        return $reglee;
    }
}
