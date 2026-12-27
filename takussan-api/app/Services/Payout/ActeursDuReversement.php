<?php

namespace App\Services\Payout;

use App\Models\Payout;
use App\Models\User;
use App\Services\Lecture\AgenceDuLecteur;
use App\Services\Membership\MembershipCapabilityResolver;

/**
 * P293.06 (TCK-3581 ; ADR-0039, amendement du 2026-12-24, point 6) — qui a préparé et qui a approuvé un reversement,
 * et si l'un d'eux n'est plus membre. Au seul personnel de l'agence, jamais au bénéficiaire, même du personnel.
 *
 * Un constat : aucun geste n'est refusé. Il ne dit pas si le membre est suspendu, retiré ou bloqué.
 */
final class ActeursDuReversement
{
    public function __construct(private readonly MembershipCapabilityResolver $resolver) {}

    /** @return array{issuer?: ?array<string, mixed>, approver?: ?array<string, mixed>} `[]` pour tout autre lecteur */
    public function projection(User $lecteur, Payout $reversement): array
    {
        if (! AgenceDuLecteur::personnel($lecteur, $reversement->agency_id)
            || in_array((int) $lecteur->id, [(int) $reversement->landlord_id, $reversement->beneficiaryUserId()], true)) {
            return [];
        }

        return [
            'issuer' => $this->acteur($reversement->issuer, (int) $reversement->agency_id),
            'approver' => $this->acteur($reversement->approver, (int) $reversement->agency_id),
        ];
    }

    /** @return array{id: int, name: string, no_longer_member: bool}|null */
    private function acteur(?User $acteur, int $agencyId): ?array
    {
        return $acteur === null ? null : [
            'id' => $acteur->id,
            'name' => $acteur->nameWithoutContact(),
            'no_longer_member' => $this->resolver->aQuitteLePersonnel($acteur, $agencyId),
        ];
    }
}
