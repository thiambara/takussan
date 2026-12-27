<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\User;
use App\Services\Billing\PlatformPayoutRefundSignal;
use Illuminate\Http\Request;

class PlatformPayoutResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'agency_id' => $this->agency_id,
            // TCK-3043 — l'agence et les trois mains NOMMÉES, quand la console les a chargées
            // (`Admin\PlatformPayoutController::named()`). Absentes de `/api/me/payouts`, qui emploie
            // la même ressource : l'agence n'y lit pas le nom des opérateurs de la plateforme.
            'agency' => $this->whenLoaded('agency', fn () => ['id' => (int) $this->agency->id, 'name' => $this->agency->name]),
            'closed_by' => $this->whenLoaded('closer', fn () => self::person($this->closer)),
            'approver' => $this->whenLoaded('approver', fn () => self::person($this->approver)),
            'paid_by' => $this->whenLoaded('payer', fn () => self::person($this->payer)),
            // Castés « date » sur le modèle : une période comptable n'a pas d'heure (ADR-0018).
            // Ils sortaient en `2026-08-17T00:00:00+00:00` quand PayoutResource et
            // BankStatementResource émettaient `2026-08-17` sur exactement le même cast.
            'period_start' => $this->calendarDate($this->period_start),
            'period_end' => $this->calendarDate($this->period_end),
            'gross_amount' => (float) $this->gross_amount,
            'platform_fee_amount' => (float) $this->platform_fee_amount,
            'net_amount' => (float) $this->net_amount,
            'currency' => $this->currency,
            'status' => $this->status?->value,
            'approved_by' => $this->approved_by,
            // TCK-594 (ADR-0039 §4) — les trois mains : qui a clôturé, approuvé, payé.
            'closed_by_id' => $this->closed_by_id,
            'approved_at' => $this->iso($this->approved_at),
            'paid_by_id' => $this->paid_by_id,
            'payment_reference' => $this->payment_reference,
            'processed_at' => $this->iso($this->processed_at),
            'failure_reason' => $this->failure_reason,
            'metadata' => $this->metadata ?? [],
            // TCK-2320 (P39.07) — les lignes remboursées depuis le paiement du reversement : un
            // signal, sans montant (la compensation n'est pas décidée).
            'refunded_since_paid' => PlatformPayoutRefundSignal::of($this->resource),
            // TCK-1205 (P95.01) — absente quand la ventilation n'est pas calculée (liste, clôture) :
            // une clé nulle se lisait « aucune ventilation ».
            'breakdown' => $this->when(array_key_exists('breakdown', $this->additional), fn () => $this->additional['breakdown']),
            // TCK-3043 — les lignes du reversement, bornées (`PlatformPayoutService::payments()`),
            // sur la seule projection du `show` de la console.
            'payments' => $this->when(array_key_exists('payments', $this->additional), fn () => $this->additional['payments']),
            'payments_count' => $this->when(array_key_exists('payments_count', $this->additional), fn () => $this->additional['payments_count']),
            // TCK-3455 (P293.08) — personne ne peut approuver aujourd'hui, sur la même projection.
            'no_approver_left' => $this->when(array_key_exists('no_approver_left', $this->additional), fn () => $this->additional['no_approver_left']),
            'created_at' => $this->iso($this->created_at),
            'updated_at' => $this->iso($this->updated_at),
        ];
    }

    /** Un compte montré à l'opérateur : son nom, jamais son adresse (TCK-815). */
    private static function person(?User $user): ?array
    {
        return $user === null ? null : ['id' => (int) $user->id, 'name' => $user->nameWithoutContact()];
    }
}
