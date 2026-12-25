<?php

namespace App\Jobs\Notifications;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BookingStatus;
use App\Models\Lease;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Visit\VisitSchedulingService;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\LazyCollection;

/**
 * TCK-3617 (P295.05 ; ADR-0048, amendement du 2026-12-25) — l'agence vient d'être suspendue : UN avis à chaque locataire
 * d'un bail en cours et à chaque client qui a une demande, une réservation ou une visite à venir. Jamais le motif.
 *
 * Une personne n'en reçoit qu'un, quel que soit le nombre de ses dossiers, et même si l'agence est suspendue deux fois
 * dans la journée : la notification déjà écrite fait foi pour un compte, une marque de cache d'un jour pour un contact
 * sans compte. Rejoué, le job ne reprend donc que ceux qui n'ont rien reçu.
 */
class PrevenirLesTiersDeLaSuspension implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    private const HEURES = 24;

    public int $tries = 3;

    public int $uniqueFor = 3600;

    public function __construct(public readonly int $agencyId) {}

    public function uniqueId(): string
    {
        return (string) $this->agencyId;
    }

    public function handle(NotificationService $notifications): void
    {
        $agence = Agency::query()->whereKey($this->agencyId)->where('status', AgencyStatus::Suspended)->first(['id', 'name']);
        if ($agence === null) {
            return;
        }

        foreach ($this->destinataires() as $destinataire) {
            if ($this->premierAvis($destinataire)) {
                $notifications->send(
                    $destinataire,
                    NotificationCode::AgencySuspendedForClient,
                    ['agency' => (string) $agence->name],
                    data: ['agency_id' => $this->agencyId],
                    agencyId: $this->agencyId,
                );
            }
        }
    }

    /** @return LazyCollection<int, User|ContactSansCompte> */
    private function destinataires(): LazyCollection
    {
        return LazyCollection::make(function () {
            $baux = Lease::query()->where('agency_id', $this->agencyId)
                ->whereIn('status', User::ACTIVE_TENANT_LEASE_STATUSES)->with('tenant.user');
            foreach ($baux->lazyById(200) as $bail) {
                yield $this->duClient($bail->tenant);
            }

            $dansLAgence = fn (Builder $bien) => $bien->withTrashed()->where('agency_id', $this->agencyId);
            $reservations = Booking::query()->whereHas('property', $dansLAgence)
                ->where(fn (Builder $q) => $q
                    ->where('status', BookingStatus::Pending)
                    ->orWhere(fn (Builder $confirmee) => $confirmee->where('status', BookingStatus::Confirmed)
                        ->where(fn (Builder $fin) => $fin->whereNull('end_date')->orWhereDate('end_date', '>=', today()))))
                ->with('customer.user');
            foreach ($reservations->lazyById(200) as $reservation) {
                yield $this->duClient($reservation->customer);
            }

            // Une visite demandée par tranche n'a pas encore d'heure : elle est à venir.
            $visites = PropertyVisit::query()->whereHas('property', $dansLAgence)
                ->whereIn('status', VisitSchedulingService::ACTIVE_STATUSES)
                ->where(fn (Builder $q) => $q->whereNull('scheduled_at')->orWhere('scheduled_at', '>=', now()))
                ->with(['visitor', 'customer.user', 'property']);
            foreach ($visites->lazyById(200) as $visite) {
                yield $visite->visitor ?? $visite->customer?->user ?? ContactSansCompte::fromVisit($visite);
            }
        })->filter();
    }

    private function duClient(?Customer $client): User|ContactSansCompte|null
    {
        return $client === null ? null : $client->user ?? ContactSansCompte::fromCustomer($client);
    }

    private function premierAvis(User|ContactSansCompte $destinataire): bool
    {
        if ($destinataire instanceof User) {
            return ! AppNotification::query()
                ->where('user_id', $destinataire->id)
                ->where('code', NotificationCode::AgencySuspendedForClient->value)
                ->where('data->agency_id', $this->agencyId)
                ->where('created_at', '>=', now()->subHours(self::HEURES))
                ->exists();
        }

        // Aucun canal mobile pour ce code : sans e-mail, rien ne partirait.
        return $destinataire->hasEmail()
            && Cache::add('avis_de_suspension:'.$this->agencyId.':'.hash('sha256', $destinataire->email), true, now()->addHours(self::HEURES));
    }
}
