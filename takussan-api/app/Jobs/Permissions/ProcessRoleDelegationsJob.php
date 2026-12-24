<?php

namespace App\Jobs\Permissions;

use App\Models\RoleDelegation;
use App\Services\Permissions\RoleDelegationService;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * P282.08 (TCK-3500) — chaque délégation est isolée, et les expirations passent d'abord : une activation en échec ne
 * retient ni les autres, ni le retrait d'un accès échu. La tâche finit en échec.
 */
class ProcessRoleDelegationsJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function handle(RoleDelegationService $service): void
    {
        $echecs = new EchecsIsoles;

        // Expire active delegations that have passed their end time
        RoleDelegation::readyToExpire()->cursor()->each(function (RoleDelegation $delegation) use ($service, $echecs) {
            $echecs->isoler(['role_delegation_id' => (int) $delegation->id], fn () => $service->expire($delegation));
        });

        // Activate scheduled delegations that have reached their start time
        RoleDelegation::readyToActivate()->cursor()->each(function (RoleDelegation $delegation) use ($service, $echecs) {
            $echecs->isoler(['role_delegation_id' => (int) $delegation->id], fn () => $service->activate($delegation));
        });

        $echecs->relancerLePremier();
    }
}
