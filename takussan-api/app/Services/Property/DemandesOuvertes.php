<?php

namespace App\Services\Property;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Visit\GestesDeLaVisite;
use App\Services\Visit\VisitSchedulingService;

/**
 * TCK-3540 (P300.07) — ce qu'un bien qui change de main laisse en suspens, tel que CE lecteur peut le clore. Une lecture :
 * rien n'est refusé ni annulé ici. L'écran montre, l'agent choisit, et chaque geste passe par sa route, avec son avis.
 */
final class DemandesOuvertes
{
    /**
     * Les visites à venir du bien que le lecteur peut annuler au nom de l'agence ({@see GestesDeLaVisite::peutAnnuler()}),
     * la plus proche d'abord. Qui annule pour le bien lit déjà le nom du visiteur dans ses visites.
     *
     * @return list<array{id: int, name: ?string, status: string, scheduled_at: ?string, preferred_window: ?string}>
     */
    public function visites(Property $bien, User $lecteur): array
    {
        return PropertyVisit::query()
            ->where('property_id', $bien->id)
            ->whereIn('status', VisitSchedulingService::ACTIVE_STATUSES)
            ->where('scheduled_at', '>=', now())
            ->with(['customer', 'visitor'])
            ->orderBy('scheduled_at')->orderBy('id')
            ->get()
            ->each(fn (PropertyVisit $visite) => $visite->setRelation('property', $bien))
            ->filter(fn (PropertyVisit $visite): bool => GestesDeLaVisite::peutAnnuler($lecteur, $visite))
            ->map(fn (PropertyVisit $visite): array => [
                'id' => (int) $visite->id,
                'name' => self::premierNom($visite->customer?->full_name, $visite->visitor_name, $visite->visitor?->full_name),
                'status' => $visite->status->value,
                'scheduled_at' => BaseResource::instantOnWire($visite->scheduled_at),
                'preferred_window' => $visite->preferred_window?->value,
            ])
            ->values()->all();
    }

    private static function premierNom(?string ...$noms): ?string
    {
        foreach ($noms as $nom) {
            if ($nom !== null && trim($nom) !== '') {
                return trim($nom);
            }
        }

        return null;
    }
}
