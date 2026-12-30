<?php

namespace App\Services\Membership;

use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\RoleDelegation;
use App\Policies\BasePolicy;

/**
 * P291.08 (TCK-3445, ADR-0003 amendé le 2026-12-24) — ce qu'une capacité demande, et pour quels types
 * de rôle elle agit. **Un affichage, jamais une autorisation** : le résolveur et les policies restent
 * seuls juges, et `CapabilityEffectsTest` compare ce relevé à ce qu'ils rendent.
 *
 * TCK-3717 (P311.08) — une capacité AGIT pour un type de rôle si le geste que son nom désigne, lecture ou écriture, peut y
 * réussir. Ouvrir une autre page, ou entrer dans un lot qui n'écrit rien, ne compte pas.
 *
 * « N'agit pas » se dit d'un membre qui n'a QUE ce profil dans l'agence. Les capacités s'additionnent
 * d'un profil à l'autre : celui qui est aussi du personnel peut tirer effet de son rôle de bailleur.
 */
final class CapabilityEffects
{
    /**
     * Capacité → celles sans lesquelles elle n'ouvre pas son geste.
     *
     * @var array<string, list<Capability>>
     */
    private const REQUIRES = [
        'payouts.approve' => [Capability::PayoutsCreate],
        'leases.rent_review_force' => [Capability::LeasesRentReview],
    ];

    /**
     * Type de rôle → les capacités jugées ailleurs, mais qu'aucun geste ne lui ouvre.
     *
     * @var array<string, list<Capability>>
     */
    private const WITHOUT_EFFECT = [
        // `BankStatementPolicy` exige aussi un profil d'administrateur (ADR-0003, amendement du 2026-10-24).
        'agent' => [Capability::PaymentsReconcile],
        'agency_admin' => [],
        // Gestes du personnel (ADR-0031 § 1) : le bailleur agit sur ce qui le désigne sans capacité, et sur
        // rien d'autre.
        'owner' => [
            // Configurer l'agence reste à un admin, ses indicateurs au personnel.
            Capability::AgencyUpdate,
            // Gérer l'équipe est au personnel, ou à l'administrateur principal ({@see BasePolicy::gereLEquipeDe()}).
            Capability::TeamInvite,
            Capability::TeamSuspend,
            // Une délégation ne vaut que par un auteur du personnel ({@see RoleDelegation::peutVenirDe()}).
            Capability::TeamDelegateRole,
            // Le bien d'un autre lui est fermé ; le sien se modifie par `properties.update_own`.
            Capability::PropertiesUpdateAny,
            Capability::BookingsValidate,
            Capability::BookingsCancel,
            Capability::BookingsRefund,
            Capability::LeasesSign,
            Capability::LeasesTerminate,
            Capability::LeasesRenew,
            Capability::LeasesRefundDeposit,
            Capability::LeasesRentReview,
            Capability::PaymentsRecord,
            Capability::PaymentsRefund,
            Capability::PaymentsExport,
            Capability::PaymentsReconcile,
            Capability::InvoicesWriteOff,
            Capability::InvoicesSend,
            Capability::OwnersUpdate,
            Capability::CrmViewAll,
            Capability::CrmExport,
            Capability::MaintenanceClose,
            Capability::MessagingCopilot,
            Capability::PayoutsCreate,
            Capability::PayoutsApprove,
            Capability::ReportsViewAgency,
            Capability::ReportsExport,
        ],
        // Aucun espace d'agence n'est ouvert à ce profil : seuls agissent les gestes qui jugent l'agence visée.
        'service_provider' => [
            Capability::AgencyUpdate,
            Capability::AgencyUpdateKyc,
            Capability::TeamInvite,
            Capability::TeamAssignRole,
            Capability::TeamRemove,
            Capability::TeamSuspend,
            Capability::TeamDelegateRole,
            Capability::PropertiesCreate,
            Capability::PropertiesUpdateAny,
            Capability::PropertiesUpdateOwn,
            Capability::PropertiesDelete,
            Capability::PropertiesPublish,
            Capability::BookingsValidate,
            Capability::BookingsCancel,
            Capability::BookingsRefund,
            Capability::LeasesCreate,
            Capability::LeasesSign,
            Capability::LeasesTerminate,
            Capability::LeasesRenew,
            Capability::LeasesRefundDeposit,
            Capability::LeasesRentReview,
            Capability::LeasesRentReviewForce,
            Capability::PaymentsRecord,
            Capability::PaymentsRefund,
            Capability::PaymentsExport,
            Capability::PaymentsReconcile,
            Capability::InvoicesCreate,
            Capability::InvoicesWriteOff,
            Capability::InvoicesSend,
            Capability::OwnersUpdate,
            Capability::CrmViewAll,
            Capability::CrmExport,
            Capability::CrmAssign,
            Capability::MaintenanceClose,
            Capability::MessagingCopilot,
            Capability::PayoutsCreate,
            Capability::PayoutsApprove,
            Capability::ReportsViewAgency,
            Capability::ReportsExport,
            Capability::RolesEditCustom,
            Capability::BoostSpend,
        ],
    ];

    /** @return list<array{capability: string, requires: list<string>, effective_for: list<string>}> */
    public static function catalogue(): array
    {
        return array_map(static fn (Capability $capability): array => [
            'capability' => $capability->value,
            'requires' => array_map(static fn (Capability $c): string => $c->value, self::REQUIRES[$capability->value] ?? []),
            'effective_for' => array_values(array_map(
                static fn (AgencyRoleBaseType $type): string => $type->value,
                array_filter(
                    AgencyRoleBaseType::cases(),
                    static fn (AgencyRoleBaseType $type): bool => CapabilityEnforcementInventory::isEnforced($capability)
                        && ! in_array($capability, self::WITHOUT_EFFECT[$type->value], true),
                ),
            )),
        ], Capability::cases());
    }
}
