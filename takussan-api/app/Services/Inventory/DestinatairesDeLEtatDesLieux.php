<?php

namespace App\Services\Inventory;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Inventory;
use App\Models\Property;
use App\Models\User;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;
use Illuminate\Support\Collection;

/**
 * TCK-3741 (P321.01) — à qui l'on écrit au sujet d'un état des lieux, hors du fil, et l'avis lui-même : une seule
 * définition des parties, de l'agence et des paramètres, pour le PDF signé (TCK-2913, TCK-3533), la contestation et
 * la signature demandée.
 */
final class DestinatairesDeLEtatDesLieux
{
    public function __construct(private readonly NotificationService $notifications) {}

    /** @return Collection<int, User> les comptes des deux parties du bail : le locataire, puis le bailleur */
    public static function parties(Inventory $inventory): Collection
    {
        $lease = $inventory->lease;
        $tenantUserId = $lease?->tenant?->user_id;

        return collect([$tenantUserId !== null ? User::query()->find($tenantUserId) : null, $lease?->landlord])
            ->filter()
            ->unique('id')
            ->values();
    }

    /**
     * Qui l'apprend dans l'agence du bail (TCK-3533) : l'auteur de l'état des lieux s'il en est encore le personnel et
     * joignable, sinon ses administrateurs actifs.
     *
     * @return Collection<int, User>
     */
    public static function agence(Inventory $inventory): Collection
    {
        return AdminsDeLAgence::membreSinonDestinataires($inventory->conductor, $inventory->lease?->agency_id);
    }

    /** @param iterable<User> $destinataires */
    public function avertir(Inventory $inventory, NotificationCode $code, iterable $destinataires, array $facultatifs = []): void
    {
        $params = [
            'reference' => (string) ($inventory->lease?->reference_number ?? $inventory->lease_id),
            'property' => (string) (Property::withTrashed()->find($inventory->property_id)?->title ?? ''),
        ] + $facultatifs;
        $target = NotificationTarget::of('inventory', (int) $inventory->id);

        foreach ($destinataires as $user) {
            $this->notifications->send($user, $code, $params, $target);
        }
    }
}
