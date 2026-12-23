<?php

namespace App\Http\Resources\Credits;

use App\Http\Resources\Bases\BaseResource;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** TCK-633 lot F (ADR-0061 §1) — une agence vue par son portefeuille (solde et dernier mouvement posés par le contrôleur). */
class CreditWalletResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'status' => $this->status?->value,
            'balance' => (int) ($this->credit_balance ?? 0),
            'next_expiry_at' => $this->iso($this->credit_next_expiry_at ? Carbon::parse($this->credit_next_expiry_at) : null),
            // TCK-3049 — le dernier mouvement (l'opération entière, posée par le contrôleur), `null` sans mouvement.
            'last_movement' => $this->credit_last_movement ? [
                'at' => $this->iso($this->credit_last_movement['at']),
                'kind' => $this->credit_last_movement['kind'],
                'credits' => $this->credit_last_movement['credits'],
            ] : null,
        ];
    }
}
