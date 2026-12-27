<?php

namespace App\Listeners\Permissions;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Permissions\RoleDelegationActivated;
use App\Models\RoleDelegation;
use App\Services\Model\NotificationService;

/**
 * TCK-588 (ADR-0032) — le bénéficiaire et le délégant reçoivent chacun le code de leur côté,
 * rendu dans LEUR langue : `__()` rendait les deux dans la langue du processus, c'est-à-dire
 * de l'acteur.
 */
class NotifyDelegationActivated
{
    public function __construct(
        private readonly NotificationService $notificationService,
    ) {}

    public function handle(RoleDelegationActivated $event): void
    {
        $delegation = $event->delegation;
        // TCK-591 (ADR-0035) — une absence n'est pas une délégation de rôle : ce texte annonce un
        // rôle accordé, et l'absence n'en accorde aucun.
        if ($delegation->isAbsence()) {
            return;
        }
        // P275.03 (TCK-3337) — l'auteur suspendu ou parti ne confère rien : annoncer le rôle serait faux.
        if (! RoleDelegation::query()->whereKey($delegation->id)->auteurEnPoste()->exists()) {
            return;
        }
        $user = $delegation->user;
        $delegator = $delegation->delegator;
        $role = $delegation->role;
        // TCK-1471 (P161.03) — le délégant est mené aux délégations ; la cible du bénéficiaire
        // n'est pas tranchée (au porteur) et reste celle d'avant.
        $target = NotificationTarget::of('team')->forAgency($delegation->agency_id);

        // Notify beneficiary
        $this->notificationService->send($user, NotificationCode::RoleDelegationActivated, [
            'role' => $role,
            'ends_at' => $delegation->ends_at?->toDateString(),
        ], $target);

        // Notify delegator (confirmation)
        if ($delegator) {
            $this->notificationService->send($delegator, NotificationCode::RoleDelegationActivatedDelegator, [
                'role' => $role,
                'beneficiary' => trim(($user->first_name ?? '').' '.($user->last_name ?? '')),
            ], NotificationTarget::of('role_delegations')->forAgency($delegation->agency_id));
        }
    }
}
