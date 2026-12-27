<?php

namespace App\Services\Account;

use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Lease\DepositRemaining;
use App\Services\Lease\LeaseAttention;
use App\Services\Payments\DoublonsNonRendus;
use App\Services\Payments\DuplicatePayments;

/**
 * ADR-0048, amendement du 2026-12-26 (« une somme payée deux fois »), point 3 — ce qui doit encore être rendu au titulaire d'un compte :
 * ses doublons, quel que soit l'encaisseur, et la caution de ses baux finis. Annoncé avant la confirmation ; ne retient rien et ne dit
 * jamais qui doit.
 */
final class SommesDuesAuCompte
{
    /** @return list<array{kind: string, context: string, reference: ?string, amount: float, currency: string}> */
    public function de(User $user): array
    {
        $clients = Customer::query()->where('user_id', $user->id)->pluck('id')->map(fn ($id): int => (int) $id)->all();
        if ($clients === []) {
            return [];
        }

        $sommes = [];
        foreach (DoublonsNonRendus::dusA($clients) as $piece) {
            $montant = DuplicatePayments::totalARendre($piece->metadata);
            if ($montant !== null) {
                $sommes[] = ['kind' => 'duplicate', ...$this->objet($piece), 'amount' => $montant, 'currency' => $this->devise($piece->currency)];
            }
        }

        $baux = Lease::query()->whereIn('tenant_id', $clients)
            ->whereIn('status', array_map(fn (LeaseStatus $s): string => $s->value, LeaseAttention::DEPOSIT_REFUND_STATUSES))
            ->whereRaw(DepositRemaining::sql('leases').' > 0')
            ->select('leases.*')->selectRaw(DepositRemaining::sql('leases').' AS caution_a_rendre')
            ->orderBy('id')->get();
        foreach ($baux as $bail) {
            $sommes[] = ['kind' => 'deposit', 'context' => 'lease', 'reference' => $bail->reference_number,
                'amount' => (float) $bail->getAttribute('caution_a_rendre'), 'currency' => $this->devise($bail->currency)];
        }

        return $sommes;
    }

    /** @return array{context: string, reference: ?string} */
    private function objet(LeasePayment|BookingPayment|Invoice $piece): array
    {
        return match (true) {
            $piece instanceof LeasePayment => ['context' => 'lease', 'reference' => $piece->lease?->reference_number],
            $piece instanceof BookingPayment => ['context' => 'booking', 'reference' => $piece->booking?->reference_number],
            default => ['context' => 'invoice', 'reference' => $piece->reference_number],
        };
    }

    private function devise(mixed $devise): string
    {
        return $devise instanceof Currency ? $devise->value : (string) ($devise ?? Currency::XOF->value);
    }
}
