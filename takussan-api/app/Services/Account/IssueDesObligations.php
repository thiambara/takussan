<?php

namespace App\Services\Account;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Services\Admin\NominationDAdministrateur;
use App\Support\AgencyKindGuard;

/**
 * P345.05 (TCK-3987) — ce que la console dit d'une obligation qui retient un effacement : l'agence en cause, le rôle du
 * compte et le geste qui la lève. Des CODES : le front possède les textes. L'opérateur n'ouvre rien de plus : ni bail, ni
 * reversement, seule la fiche de l'agence.
 */
final class IssueDesObligations
{
    private const GESTES = [
        'lease' => 'end_lease',
        'lease_payment' => 'settle_payment',
        'invoice' => 'settle_invoice',
        'booking' => 'close_booking',
        'payout' => 'make_payout',
        'payout_due' => 'make_payout',
        'third_party_payout_due' => 'make_payout',
        'third_party_payout' => 'make_payout',
    ];

    /**
     * @param  list<array{type: string, id: int, reference: ?string, label: string, agency_id: ?int, role: string}>  $obligations
     * @return list<array<string, mixed>>
     */
    public function de(array $obligations): array
    {
        $agences = Agency::query()->whereKey(array_filter(array_unique(array_column($obligations, 'agency_id'))))
            ->get(['id', 'name', 'status', 'kind'])
            ->mapWithKeys(static fn (Agency $agence): array => [$agence->id => [
                'id' => $agence->id,
                'name' => $agence->name,
                // Les conditions de {@see NominationDAdministrateur} : le geste n'est annoncé que s'il est ouvert.
                'needs_administrator' => $agence->status === AgencyStatus::Active
                    && AgencyKindGuard::canFormTeam($agence)
                    && NominationDAdministrateur::attendue($agence),
            ]]);

        return array_map(static fn (array $o): array => [
            'type' => $o['type'],
            'id' => $o['id'],
            'reference' => $o['reference'],
            'label' => $o['label'],
            'role' => $o['role'],
            'gesture' => self::GESTES[$o['type']],
            'agency' => $agences[$o['agency_id']] ?? null,
        ], $obligations);
    }
}
