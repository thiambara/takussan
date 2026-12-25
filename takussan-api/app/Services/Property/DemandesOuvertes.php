<?php

namespace App\Services\Property;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Visit\GestesDeLaVisite;
use App\Services\Visit\VisitSchedulingService;

/**
 * TCK-3540, TCK-3542 (P300.07, P300.08) — ce qu'un bien qui change de main laisse en suspens, tel que CE lecteur peut le
 * clore. Une lecture : rien n'est refusé ni annulé ici. L'écran montre, l'agent choisit, et chaque geste passe par sa
 * route, avec son avis.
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

    /**
     * TCK-3542 (P300.08) — les candidatures et les offres encore ouvertes du bien que le lecteur peut clore, la plus
     * ancienne d'abord : `reject` pour une demande en attente qu'il peut refuser, sinon `cancel`
     * ({@see GestesDeLaReservation}) ; aucune des deux : la ligne n'est pas rendue.
     *
     * TCK-3775 (P327.04) — et les séjours non terminés, avec leurs dates : en attente, `reject` ; confirmé, sans geste
     * (`gesture` nul), à qui lit la réservation. L'annuler ouvre un remboursement : cela se fait sur sa fiche.
     *
     * @return list<array{id: int, kind: string, name: ?string, status: string, gesture: ?string, start_date: ?string, end_date: ?string}>
     */
    public function reservations(Property $bien, User $lecteur): array
    {
        $gestes = app(GestesDeLaReservation::class);

        return Booking::query()
            ->where('property_id', $bien->id)
            ->whereIn('status', [BookingStatus::Pending->value, BookingStatus::Confirmed->value])
            // Le jour du départ, un séjour n'est pas encore terminé (`annulable()`, TCK-1301).
            ->where(fn ($q) => $q->whereIn('kind', [BookingKind::Application->value, BookingKind::Offer->value])
                ->orWhere(fn ($q) => $q->where('kind', BookingKind::Stay->value)
                    ->where(fn ($q) => $q->whereNull('end_date')->orWhere('end_date', '>=', now()->toDateString()))))
            ->with('customer')
            ->orderBy('id')
            ->get()
            ->each(fn (Booking $demande) => $demande->setRelation('property', $bien))
            ->map(function (Booking $demande) use ($gestes, $lecteur): ?array {
                $sejour = $demande->kind === BookingKind::Stay;
                $geste = match (true) {
                    $gestes->peutRefuser($lecteur, $demande) => 'reject',
                    ! $sejour && $gestes->peutAnnuler($lecteur, $demande) => 'cancel',
                    default => null,
                };

                return $geste === null && ! ($sejour && $lecteur->can('view', $demande)) ? null : [
                    'id' => (int) $demande->id,
                    'kind' => $demande->kind->value,
                    'name' => self::premierNom($demande->customer?->full_name),
                    'status' => $demande->status->value,
                    'gesture' => $geste,
                    'start_date' => $sejour ? BaseResource::calendarDateOnWire($demande->start_date) : null,
                    'end_date' => $sejour ? BaseResource::calendarDateOnWire($demande->end_date) : null,
                ];
            })
            ->filter()->values()->all();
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
