<?php

namespace App\Services\Governance;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Integration;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;

/**
 * TCK-601 (E, ADR-0044 §3) — un acte de gouvernance avertit les admins ACTIFS de l'agence, sauf son
 * auteur, dans la langue de chacun (in-app + e-mail : le code n'a pas de préférence, une alerte de
 * sécurité ne se désactive pas).
 *
 * Déclenché par le JOURNAL lui-même (`Activity::created`), sur les tables ci-dessous : l'écrivain
 * d'un acte n'a rien à savoir de l'alerte, et un acte qui n'est pas journalisé ne peut pas être
 * signalé — les deux se tiennent. L'agence est celle de la ligne (résolue par son sujet, D).
 */
class GovernanceAlertService
{
    /** Événements nommés par leur écrivain. */
    public const EVENTS = [
        'role_capabilities_changed' => NotificationCode::GovernanceRoleCapabilitiesChanged,
        // TCK-3507 (P291.05) — `AgencyRoleService::assign()`.
        'role_assigned' => NotificationCode::GovernanceRoleAssigned,
        'data_exported' => NotificationCode::GovernanceDataExported,
        // TCK-594 — `PayoutApprovalThreshold::trace()` ; nom repris de sa branche, inerte avant sa fusion.
        'agency_payout_threshold_changed' => NotificationCode::GovernanceApprovalThresholdChanged,
        // TCK-293 — l'URL secrète de webhook régénérée. Seules les colonnes du jeton changent, hors de
        // la liste blanche : la ligne `updated` n'est pas écrite, celle-ci l'est par le contrôleur.
        'webhook_token_rotated' => NotificationCode::GovernanceIntegrationChanged,
    ];

    /** Événements de modèle (`Auditable`), par classe du sujet. */
    public const SUBJECT_EVENTS = [
        AgencyAdminProfile::class => [
            'created' => NotificationCode::GovernanceAdminAdded,
        ],
        Integration::class => [
            'created' => NotificationCode::GovernanceIntegrationChanged,
            'updated' => NotificationCode::GovernanceIntegrationChanged,
            'deleted' => NotificationCode::GovernanceIntegrationChanged,
        ],
    ];

    /** `data_exported` n'alerte que pour un export de données CRM (TCK-587). */
    public const CRM_EXPORT_ENTITIES = ['customers'];

    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(Activity $activity): void
    {
        // Le code d'abord : il se lit sans requête, et presque aucune ligne du journal n'en a.
        $code = $this->codeFor($activity);
        if ($code === null || $activity->agency_id === null) {
            return;
        }

        // Un acte de gouvernance a un AUTEUR : une écriture sans acteur (seeder, commande, migration)
        // n'est pas le geste d'un membre, et n'avertit personne.
        $author = $activity->causer;
        if (! $author instanceof User) {
            return;
        }

        // TCK-1763 (P161.05) — l'alerte ouvre `/app/agency/audit`, réservée aux agences `standard`
        // (`PAGES_ADMIN`) : un espace `individual` n'en reçoit aucune, comme `ReviewNotifier::toModerate`.
        if (Agency::query()->whereKey($activity->agency_id)->value('kind') !== AgencyKind::Standard) {
            return;
        }

        // P193.05 (TCK-2053) — `nameWithoutContact()` : un compte sans nom n'écrit pas un trou.
        $params = $this->paramsFor($code, $activity, $author->nameWithoutContact());

        foreach ($this->recipients((int) $activity->agency_id, $author->id) as $admin) {
            $this->notifications->send($admin, $code, $params, NotificationTarget::of('audit')->forAgency($activity->agency_id));
        }
    }

    private function codeFor(Activity $activity): ?NotificationCode
    {
        $event = (string) $activity->event;

        if (isset(self::EVENTS[$event])) {
            if ($event === 'data_exported'
                && ! in_array($activity->properties?->get('entity'), self::CRM_EXPORT_ENTITIES, true)) {
                return null;
            }

            return self::EVENTS[$event];
        }

        return self::SUBJECT_EVENTS[$activity->subject_type][$event] ?? null;
    }

    /** @return array<string, string> */
    private function paramsFor(NotificationCode $code, Activity $activity, string $actor): array
    {
        $subject = $activity->subject;

        return match ($code) {
            NotificationCode::GovernanceRoleCapabilitiesChanged => ['role' => $this->roleParam($subject), 'actor' => $actor],
            NotificationCode::GovernanceRoleAssigned => [
                'role' => $this->roleParam(AgencyRole::query()->find($activity->properties?->get('to_role_id'))),
                'member' => (string) ($subject?->user?->nameWithoutContact() ?? ''),
                'actor' => $actor,
            ],
            NotificationCode::GovernanceAdminAdded => ['member' => (string) ($subject?->user?->nameWithoutContact() ?? ''), 'actor' => $actor],
            NotificationCode::GovernanceIntegrationChanged => [
                'provider' => (string) ($subject?->provider ?? $activity->attribute_changes?->get('old')['provider'] ?? ''),
                'actor' => $actor,
            ],
            default => ['actor' => $actor],
        };
    }

    /**
     * P164.04 (TCK-1808) — un rôle système se range par son code (`base_profile_type`), traduit au
     * rendu dans la langue du destinataire : son `name` n'est qu'un défaut français
     * (`AgencyRoleBaseType::defaultRoleName()`). Un rôle créé garde le nom que l'agence a saisi.
     */
    private function roleParam(mixed $subject): string
    {
        if ($subject instanceof AgencyRole && $subject->is_system && $subject->base_profile_type instanceof AgencyRoleBaseType) {
            return $subject->base_profile_type->value;
        }

        return (string) ($subject?->name ?? '');
    }

    /** @return iterable<User> */
    private function recipients(int $agencyId, int $authorId): iterable
    {
        // TCK-1318 — la liste unique (profil actif, compte joignable), moins l'auteur du geste.
        return AdminsDeLAgence::destinataires($agencyId)
            ->reject(fn (User $user): bool => $user->id === $authorId);
    }
}
