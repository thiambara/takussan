<?php

namespace App\Services\Account;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Lease;
use App\Services\Admin\NominationDAdministrateur;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\FinDeBailParLaConsole;
use App\Services\Lease\GestesDuBail;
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
        'duplicate_refund_due' => 'refund_duplicate',
    ];

    public function __construct(private readonly EarlyTerminationService $preavis) {}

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

        $baux = Lease::query()->with(['agency', 'landlord'])
            ->whereKey(array_column(array_filter($obligations, static fn (array $o): bool => $o['type'] === 'lease'), 'id'))
            ->get()->keyBy('id');

        return array_map(fn (array $o): array => [
            'type' => $o['type'],
            'id' => $o['id'],
            'reference' => $o['reference'],
            'label' => $o['label'],
            'role' => $o['role'],
            'gesture' => self::GESTES[$o['type']],
            ...($o['type'] === 'lease' ? $this->finDuBail($baux[$o['id']]) : []),
            'agency' => $agences[$o['agency_id']] ?? null,
        ], $obligations);
    }

    /**
     * P345.02 (TCK-3991) — le bail dont personne d'autre ne peut décider : la console y met fin, à la date dite ; une fin déjà
     * posée, ou qui tombe avant le terme du préavis, s'attend.
     *
     * @return array{}|array{gesture: string, effective_date: ?string}
     */
    private function finDuBail(Lease $bail): array
    {
        if (GestesDuBail::preavisEnCours($bail)) {
            return ['gesture' => 'await_lease_end', 'effective_date' => $bail->early_termination_effective_date?->toDateString()];
        }
        if (! FinDeBailParLaConsole::ouverte($bail)) {
            return [];
        }

        return GestesDuBail::preavisTientAvantLaFin($bail)
            ? ['gesture' => 'end_lease_by_console', 'effective_date' => $this->preavis->premiereDateDEffet($bail)->toDateString()]
            : ['gesture' => 'await_lease_end', 'effective_date' => $bail->end_date?->toDateString()];
    }
}
