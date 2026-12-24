<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\BankStatement;
use App\Models\Enums\Capability;
use App\Models\User;

class BankStatementPolicy
{
    /**
     * TCK-2260 (P116.07, ADR-0003, amendement du 2026-10-24) — le rapprochement bancaire : l'admin
     * de l'agence ET `payments.reconcile` à cette agence, l'admin principal passant (il ne s'en
     * enferme pas dehors), comme {@see AgencyPolicy::configure()}.
     *
     * TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — LIRE (liste, détail, lignes, mapping CSV,
     * reste à rapprocher, recherche de paiements) demande la capacité en lecture : la suspension ne la
     * ferme pas. Les gestes passent par {@see self::create()}.
     */
    public function viewAny(User $user, Agency $agency): bool
    {
        return $this->administre($user, $agency)
            && ($user->id === $agency->primary_admin_id || $user->canReadAt(Capability::PaymentsReconcile, $agency));
    }

    public function view(User $user, BankStatement $statement): bool
    {
        return $this->viewAny($user, $statement->agency);
    }

    /** Tout geste du rapprochement : importer, clôturer, lier, écarter. */
    public function create(User $user, Agency $agency): bool
    {
        return $this->administre($user, $agency)
            && ($user->id === $agency->primary_admin_id || $user->canActAt(Capability::PaymentsReconcile, $agency));
    }

    public function finalize(User $user, BankStatement $statement): bool
    {
        return $this->create($user, $statement->agency);
    }

    private function administre(User $user, Agency $agency): bool
    {
        if ($user->agency_id !== $agency->id) {
            return false;
        }

        return $user->id === $agency->primary_admin_id || $user->isAgencyAdminAt((int) $agency->id);
    }
}
