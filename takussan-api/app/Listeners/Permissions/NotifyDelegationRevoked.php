<?php

namespace App\Listeners\Permissions;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Permissions\RoleDelegationRevoked;
use App\Services\Model\NotificationService;

/**
 * TCK-588 (ADR-0032) — le bénéficiaire et le délégant reçoivent chacun le code de leur côté,
 * rendu dans LEUR langue : `__()` rendait les deux dans la langue du processus, c'est-à-dire
 * de l'acteur.
 */
class NotifyDelegationRevoked
{
    public function __construct(
        private readonly NotificationService $notificationService,
    ) {}

    public function handle(RoleDelegationRevoked $event): void
    {
        $delegation = $event->delegation;
        // TCK-591 (ADR-0035) — une absence n'est pas une délégation de rôle : ce texte annonce un
        // rôle accordé, et l'absence n'en accorde aucun.
        if ($delegation->isAbsence()) {
            return;
        }
        $user = $delegation->user;
        $delegator = $delegation->delegator;
        $role = $delegation->role;
        // TCK-1471 (P161.03) — le délégant est mené aux délégations ; la cible du bénéficiaire
        // n'est pas tranchée (au porteur) et reste celle d'avant.
        $target = NotificationTarget::of('team')->forAgency($delegation->agency_id);

        // Notify beneficiary
        $this->notificationService->send($user, NotificationCode::RoleDelegationRevoked, ['role' => $role], $target);

        // Notify delegator (confirmation) — sauf un ancien membre (P275.03, TCK-3337) : l'avis nommerait
        // le bénéficiaire à quelqu'un qui n'est plus de l'agence.
        if ($delegator && $delegation->auteurEstEncoreMembre()) {
            $this->notificationService->send($delegator, NotificationCode::RoleDelegationRevokedDelegator, [
                'role' => $role,
                'beneficiary' => trim(($user->first_name ?? '').' '.($user->last_name ?? '')),
            ], NotificationTarget::of('role_delegations')->forAgency($delegation->agency_id));
        }
    }
}
