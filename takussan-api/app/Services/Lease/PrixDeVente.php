<?php

namespace App\Services\Lease;

use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Model\LeasePaymentService;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4062 (ADR-0174) — l'argent d'une vente : son prix, ce que l'acheteur en a versé (l'acompte compris), ce qui reste, et la
 * saisie d'une part du prix. Une part se saisit REÇUE : le contrat ne dit pas d'échéancier du prix, donc aucune ligne en attente ne
 * naît, ni relance, ni retard, ni paiement en ligne.
 */
final class PrixDeVente
{
    private const OUVERTES = [PaymentStatus::Pending, PaymentStatus::Late, PaymentStatus::PartiallyPaid];

    public function __construct(private readonly LeasePaymentService $paiements) {}

    /**
     * `recordable` : ce qu'une saisie peut encore porter ; l'acompte attendu a sa propre ligne, il s'encaisse par elle.
     *
     * @return array{price: float, received: float, remaining: float, recordable: float}|null `null` hors d'une vente
     */
    public static function etat(Lease $vente): ?array
    {
        if ($vente->type !== LeaseType::Sale) {
            return null;
        }
        $prix = (float) ($vente->sale_price ?? 0);
        $recu = $vente->collectedDeposit();
        $reste = max(round($prix - $recu, 2), 0.0);
        $attendu = $reste <= 0 ? 0.0 : (float) $vente->payments()
            ->where('payment_type', LeasePaymentType::Deposit->value)
            ->whereIn('status', array_map(fn (PaymentStatus $s): string => $s->value, self::OUVERTES))
            ->sum('amount');

        return ['price' => $prix, 'received' => $recu, 'remaining' => $reste, 'recordable' => max(round($reste - $attendu, 2), 0.0)];
    }

    /** Une vente signée, dont une part du prix reste à saisir. */
    public static function recevable(Lease $vente): bool
    {
        return $vente->type === LeaseType::Sale && $vente->status === LeaseStatus::Active && self::etat($vente)['recordable'] > 0;
    }

    /** @param  array{amount: float|int|string, paid_at?: mixed, payment_method?: ?string, transaction_id?: ?string}  $data */
    public function recevoir(Lease $vente, User $par, array $data): LeasePayment
    {
        return DB::transaction(function () use ($vente, $par, $data): LeasePayment {
            // Le même verrou que `LeasePaymentService::create` : deux saisies ne dépassent pas le prix ensemble.
            $vente = Lease::query()->whereKey($vente->getKey())->lock('for no key update')->firstOrFail();
            abort_code_unless($vente->type === LeaseType::Sale, 422, 'lease_payment.not_a_sale');
            abort_code_unless($vente->status === LeaseStatus::Active, 422, 'lease_payment.lease_not_active');

            $montant = Currency::roundAmount((float) $data['amount'], $vente->currency?->value ?? 'XOF');
            abort_code_if($montant <= 0 || $montant > self::etat($vente)['recordable'] + 0.001, 422, 'lease_payment.exceeds_sale_price');

            $recuLe = $data['paid_at'] ?? now();
            $jour = now()->parse($recuLe)->setTimezone('Africa/Dakar')->toDateString();
            $ligne = $this->paiements->create($vente, $par, [
                'amount' => $montant, 'payment_type' => LeasePaymentType::SalePrice->value,
                'period_start' => $jour, 'period_end' => $jour, 'due_date' => $jour,
            ]);

            return $this->paiements->markPaid($ligne, [...$data, 'paid_at' => $recuLe], $par);
        });
    }
}
