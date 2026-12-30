<?php

namespace App\Services\Account;

/**
 * P339.01 (TCK-4007 ; ADR-0033, amendement du 2026-12-26) — ce qui se dit d'une obligation AVANT la preuve : sa nature, et
 * rien d'autre. Ni référence, ni nom, ni montant : la liste complète reste derrière le code.
 */
final class NaturesDesObligations
{
    /** `agency_admin_succession` n'y est pas : la décision ne nomme que ces quatre natures, elle se dit donc après la preuve. */
    private const NATURES = [
        'lease' => ['lease'],
        'payment' => ['lease_payment', 'invoice', 'duplicate_refund_due'],
        'booking' => ['booking'],
        'payout' => ['payout', 'payout_due', 'third_party_payout_due', 'third_party_payout'],
    ];

    /**
     * @param  array<int, array{type: string}>  $obligations  {@see AccountDeletionService::collectOpenObligations()}
     * @return list<string>
     */
    public static function de(array $obligations): array
    {
        return array_keys(array_filter(self::NATURES, fn (array $types): bool => array_intersect($types, array_column($obligations, 'type')) !== []));
    }
}
