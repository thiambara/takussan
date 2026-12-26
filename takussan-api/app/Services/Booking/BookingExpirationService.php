<?php

namespace App\Services\Booking;

use App\Events\Booking\BookingClosed;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingCounterOffer;
use App\Models\BookingDossierItem;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CounterOfferStatus;
use App\Models\User;
use App\Notifications\BookingExpiredNotification;
use App\Services\Admin\TempsDeMaintenance;
use App\Services\Membership\AdminsDeLAgence;
use App\Support\FinInclusive;
use App\Support\Jobs\EchecsIsoles;
use App\Support\Logging\SafeExceptionContext;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class BookingExpirationService
{
    public const BATCH_SIZE = 100;

    /** Le défaut d'`AgencySettings`, que ce service lit par `Agency::setting()`. */
    public const DEFAULT_EXPIRY_HOURS = 48;

    /** L'échéance propre d'une demande saisie sans date ({@see self::echeanceParDefaut()}). */
    public const DEFAULT_DEADLINE_DAYS = 7;

    public const LOCK_KEY = 'expire-bookings';

    public const LOCK_TTL_SECONDS = 600;

    /** TCK-596 — `expiry_reason` : seuil de l'agence, `expire-now`, échéance propre. */
    public const REASON_AUTO = 'auto';

    public const REASON_MANUAL = 'manual';

    public const REASON_DEADLINE = 'deadline';

    /**
     * Get the expiry threshold in hours for a given agency.
     * Returns 0 if auto-expiration is disabled.
     */
    public function getExpiryThresholdHours(Agency $agency): int
    {
        // TCK-970 — l'entier, ou le défaut (`DEFAULT_EXPIRY_HOURS`) si la clé est absente ou illisible.
        $hours = $agency->setting('booking_pending_expiry_hours');

        // Validate range: 0 means disabled, otherwise 1-168
        if ($hours === 0) {
            return 0;
        }

        if ($hours < 0) {
            return self::DEFAULT_EXPIRY_HOURS;
        }

        return min(max($hours, 1), 168);
    }

    /**
     * Check if auto-expiration is enabled for the agency.
     */
    public function isAutoExpirationEnabled(Agency $agency): bool
    {
        return $this->getExpiryThresholdHours($agency) > 0;
    }

    /**
     * TCK-3576 (P304.08) — l'échéance d'une demande dont personne n'a choisi la date : 7 jours, sauf quand l'agence du
     * bien a désactivé l'expiration (seuil à 0) — « désactivé » vaut alors ici comme sur le site public.
     */
    public function echeanceParDefaut(?Agency $agency): ?CarbonInterface
    {
        return $agency !== null && ! $this->isAutoExpirationEnabled($agency)
            ? null
            : now()->addDays(self::DEFAULT_DEADLINE_DAYS);
    }

    /**
     * TCK-575 — l'instant à partir duquel une demande EN ATTENTE expire faute de réponse, ou
     * `null` si rien ne la fera expirer (ou si elle n'est plus en attente).
     *
     * Deux mécanismes expirent une demande, et c'est le PREMIER échu qui s'applique :
     *
     * - le seuil de l'agence (`booking_pending_expiry_hours`, 48 h par défaut, 0 = désactivé),
     *   compté depuis `created_at` — `ExpirePendingBookingsJob`, toutes les 15 minutes ;
     * - l'échéance propre de la demande, `expires_at` (celle que pose
     *   {@see self::echeanceParDefaut()} à défaut d'une date choisie) — `ExpireBookings`, toutes les heures.
     *
     * TCK-3524 (P294.06, ADR-0147) — chacune est repoussée du temps d'une fenêtre de maintenance où elle est tombée,
     * comme les deux tâches le jugent ({@see TempsDeMaintenance}).
     *
     * TCK-3537 (P299.02, ADR-0110 amendé) — une contre-offre ouverte tient l'offre : l'échéance est la fin de sa validité.
     * Refusée ou échue, le seuil de l'agence repart de cet instant, et une échéance par défaut ne coupe pas avant ce délai.
     *
     * TCK-3757 (P325.01, ADR-0110 amendé) — la date de validité choisie par l'acheteur est la SEULE échéance de son offre,
     * contre-offre close comprise : le seuil de l'agence ne la ferme pas.
     *
     * TCK-3761 (P325.04) — l'échéance d'un séjour ne dépasse pas la fin du jour d'arrivée, heure de Dakar. Une demande sans
     * échéance (agence au seuil 0, bien sans agence) n'en gagne pas une.
     *
     * TCK-3853 (P325.03, ADR-0110 amendé) — la première demande d'une pièce tient la demande trois jours, sans raccourcir une
     * échéance plus lointaine ni en donner une à qui n'en a pas. Au dépôt, ou au bout des trois jours, le seuil repart.
     *
     * Le front l'affiche à la confirmation d'une demande, au lieu du « sous 48h » écrit en dur qui
     * ignorait le réglage de l'agence. Mesuré le 2026-09-24 : `expires_at` seul rendait 7 jours
     * pour une agence au seuil de 48 h — il ne pouvait pas servir tel quel.
     */
    public function responseDeadline(Booking $booking): ?CarbonInterface
    {
        if ($booking->status !== BookingStatus::Pending || $booking->expired_at !== null) {
            return null;
        }

        $pieces = $this->piecesDemandees($booking);
        $closes = $pieces->map(fn (BookingDossierItem $piece) => $this->tenueCloseLe($piece));
        $echeance = $this->echeanceSansLesTenues($booking, $closes->filter()->max());
        $tenue = $pieces->filter(fn (BookingDossierItem $piece, int $i): bool => $closes[$i] === null)
            ->map(fn (BookingDossierItem $piece) => $this->finDeTenue($piece))->max();

        return $echeance === null || $tenue === null ? $echeance : max($echeance, $tenue);
    }

    /** L'échéance sans les pièces encore attendues ; `$pieceCloseLe`, la dernière close, d'où repart le seuil. */
    private function echeanceSansLesTenues(Booking $booking, ?CarbonInterface $pieceCloseLe): ?CarbonInterface
    {
        $contreOffre = $this->derniereContreOffre($booking);
        if ($contreOffre?->isOpen()) {
            return $contreOffre->finDeValidite();
        }
        $maintenance = app(TempsDeMaintenance::class);
        if (self::porteLaDateDeLAcheteur($booking)) {
            return $maintenance->echeanceRendue(CarbonImmutable::instance($booking->expires_at));
        }
        $reprise = collect([$contreOffre?->closeLe(), $pieceCloseLe])->filter()->max();

        $agency = $booking->agency_id !== null ? $booking->agency : null;
        $heures = $agency !== null ? $this->getExpiryThresholdHours($agency) : 0;

        $echeances = [];
        if ($booking->expires_at !== null) {
            $propre = CarbonImmutable::instance($booking->expires_at);
            $echeances[] = $reprise !== null
                ? $propre->max($reprise->addHours($heures ?: self::DEFAULT_EXPIRY_HOURS))
                : $propre;
        }

        $depart = $reprise ?? ($booking->created_at !== null ? CarbonImmutable::instance($booking->created_at) : null);
        if ($heures > 0 && $depart !== null) {
            $echeances[] = $depart->addHours($heures);
        }

        // Au seuil 0, l'agence a choisi que rien n'expire : seule l'échéance envoyée avec la demande y vaut.
        if ($echeances !== [] && ($heures > 0 || $booking->agency_id === null)
            && $booking->kind === BookingKind::Stay && $booking->start_date !== null) {
            $echeances[] = CarbonImmutable::instance(FinInclusive::de($booking->start_date->toDateString()));
        }

        return $echeances === [] ? null : min(array_map(fn (CarbonImmutable $e) => $maintenance->echeanceRendue($e), $echeances));
    }

    /**
     * TCK-3761 (P325.04) — les séjours dont le jour d'arrivée est fini, la borne de {@see self::responseDeadline()} en requête.
     *
     * @param  Builder<Booking>  $query
     */
    public function whereArriveePassee(Builder $query): void
    {
        app(TempsDeMaintenance::class)->whereEchue($query->where('kind', BookingKind::Stay->value), 'start_date', 24);
    }

    /** TCK-3757 — `expires_at` est la fin du jour choisi (`offer_expires_at`) : les deux s'écrivent ensemble, à la création. */
    private static function porteLaDateDeLAcheteur(Booking $booking): bool
    {
        return $booking->kind === BookingKind::Offer && $booking->offer_expires_at !== null && $booking->expires_at !== null;
    }

    /**
     * Les pièces dont la première demande tient la réservation. Aucune pour un séjour, qui n'a pas de dossier, ni pour une
     * offre datée, dont la date est la seule échéance.
     *
     * @return Collection<int, BookingDossierItem>
     */
    private function piecesDemandees(Booking $booking): Collection
    {
        return $booking->kind === BookingKind::Stay || self::porteLaDateDeLAcheteur($booking)
            ? collect()
            : $booking->piecesDemandees->toBase();
    }

    private function finDeTenue(BookingDossierItem $piece): CarbonInterface
    {
        return app(TempsDeMaintenance::class)->echeanceRendue($piece->finDeTenue());
    }

    /** L'instant où la pièce a cessé de tenir la demande : son dépôt, au plus tard la fin des trois jours. `null` si elle la tient. */
    private function tenueCloseLe(BookingDossierItem $piece): ?CarbonInterface
    {
        $fin = $this->finDeTenue($piece);
        if ($piece->document_exists && $piece->received_at !== null) {
            return min($fin, CarbonImmutable::instance($piece->received_at));
        }

        return $fin->isFuture() ? null : $fin;
    }

    /** Seule une offre d'achat reçoit une contre-offre : rien à lire pour les autres natures. */
    private function derniereContreOffre(Booking $booking): ?BookingCounterOffer
    {
        return $booking->kind === BookingKind::Offer ? $booking->latestCounterOffer : null;
    }

    /**
     * Expire pending bookings that have passed the threshold.
     * Returns array with count of expired bookings and any errors.
     *
     * @return array{expired_count: int, errors: array<string>}
     */
    public function expirePendingBookings(): array
    {
        $lock = Cache::lock(self::LOCK_KEY, self::LOCK_TTL_SECONDS);

        if (! $lock->get()) {
            Log::info('BookingExpirationService: Could not acquire lock, another instance is running');

            return ['expired_count' => 0, 'errors' => ['Could not acquire lock']];
        }

        try {
            $expiredCount = 0;
            $errors = [];
            $remaining = self::BATCH_SIZE;

            foreach (Agency::cursor() as $agency) {
                if ($remaining <= 0) {
                    break;
                }

                if (! $this->isAutoExpirationEnabled($agency)) {
                    continue;
                }

                $bookings = $this->getEligibleBookings($agency, $remaining);

                foreach ($bookings as $booking) {
                    try {
                        if ($this->expireBooking($booking)) {
                            $expiredCount++;
                        }
                        $remaining--;
                    } catch (\Exception $e) {
                        // TCK-601 (ADR-0044 §2) — la chaîne poussée dans `$errors` est journalisée
                        // par le job : elle porte la classe et le SQLSTATE, jamais le message.
                        $safe = SafeExceptionContext::of($e);
                        $errors[] = sprintf(
                            'Failed to expire booking %d: %s%s',
                            $booking->id,
                            $safe['exception'],
                            isset($safe['sqlstate']) ? ' (SQLSTATE '.$safe['sqlstate'].')' : '',
                        );
                        Log::error('Booking expiration failed', ['booking_id' => $booking->id] + $safe);
                    }
                }
            }

            return ['expired_count' => $expiredCount, 'errors' => $errors];
        } finally {
            $lock->release();
        }
    }

    /**
     * Expire a single booking manually (admin action). Returns true on
     * success, false if the booking is no longer in an expirable state
     * (e.g. raced to confirmed/cancelled/expired between controller check
     * and service call).
     */
    public function expireBookingManually(Booking $booking, ?int $userId = null): bool
    {
        return $this->expire($booking, self::REASON_MANUAL, $userId);
    }

    /**
     * TCK-596 — LA voie d'expiration, pour les trois chemins : le seuil de l'agence
     * (`ExpirePendingBookingsJob`, `auto`), l'échéance propre (`ExpireBookings`, `deadline`) et
     * `expire-now` (`manual`). Elle pose `expired_at` et `expiry_reason`, journalise, prévient le
     * client et l'agent, et émet `BookingClosed` — un acompte encaissé devient une tâche.
     *
     * `ExpireBookings` faisait un `update` de masse du seul statut : ni colonnes, ni journal, ni
     * notification. Une demande expirée à son échéance restait `expired_at = null` sans que son
     * client le sache.
     *
     * Rend `false` si la réservation n'est plus expirable (elle a changé d'état entre-temps, ou une contre-offre ou une pièce demandée la tient) : la
     * ligne est verrouillée puis relue avant toute écriture.
     */
    public function expire(Booking $booking, string $reason, ?int $userId = null): bool
    {
        return DB::transaction(function () use ($booking, $reason, $userId): bool {
            Booking::query()->whereKey($booking->getKey())->lockForUpdate()->first();
            $booking->refresh();

            if (! $this->canBeExpired($booking)) {
                return false;
            }
            // TCK-3537 (P299.02) — une contre-offre proposée ou close repousse l'échéance ; TCK-3757 (P325.01) — la date de
            // l'acheteur aussi ; TCK-3853 (P325.03) — et une pièce demandée. `expire-now` ne les regarde pas.
            if ($reason !== self::REASON_MANUAL
                && ($this->derniereContreOffre($booking) !== null || self::porteLaDateDeLAcheteur($booking)
                    || $this->piecesDemandees($booking)->isNotEmpty())
                && $this->responseDeadline($booking)?->isFuture()) {
                return false;
            }

            $booking->update([
                'status' => BookingStatus::Expired,
                'expired_at' => now(),
                'expiry_reason' => $reason,
            ]);
            // TCK-2152 (P200.01) — un checkout encore ouvert ne soldera plus une réservation close.
            $booking->cancelPendingPayments();

            $this->logExpiration($booking, $reason, $userId);
            $this->sendNotifications($booking);

            BookingClosed::dispatch($booking, BookingClosed::REASON_EXPIRED, $userId);

            return true;
        });
    }

    /**
     * TCK-2873 (ADR-0110 § 5) — passe `expired` les contre-offres encore `pending` dont la validité
     * (`valid_until`, un jour inclus jusqu'à la fin de la journée de Dakar) est passée, une à une par
     * {@see BookingCounterOfferService::expire()} (relue sous verrou, journalisée sur la réservation).
     * L'offre elle-même n'est pas touchée : elle reste en attente, à son montant d'origine. Appelée
     * par `ExpireBookings`, la tâche des échéances propres, qui se met en échec par `$echecs` (TCK-3492).
     *
     * @return int le nombre de contre-offres expirées
     */
    public function expireCounterOffers(EchecsIsoles $echecs): int
    {
        $count = 0;
        $service = app(BookingCounterOfferService::class);

        BookingCounterOffer::query()
            ->where('status', CounterOfferStatus::Pending->value)
            ->where('valid_until', '<', BookingCounterOfferService::today()->toDateString())
            ->select('id')
            ->chunkById(self::BATCH_SIZE, function ($rows) use ($service, $echecs, &$count): void {
                foreach (BookingCounterOffer::query()->whereKey($rows->pluck('id'))->get() as $counterOffer) {
                    $echecs->isoler(['booking_counter_offer_id' => $counterOffer->id], function () use ($service, $counterOffer, &$count): void {
                        if ($service->expire($counterOffer)) {
                            $count++;
                        }
                    });
                }
            });

        return $count;
    }

    /**
     * Get eligible bookings for expiration (pending, past the agency threshold or the arrival day of a stay, not already expired).
     *
     * TCK-3537 (P299.02) — sans les offres qu'une contre-offre tient encore : elles occuperaient les places du paquet.
     * TCK-3757 (P325.01) — ni celles dont l'acheteur a choisi la date : `ExpireBookings` les ferme à cette date.
     * TCK-3853 (P325.03) — ni celles qu'une pièce demandée tient encore, ou a tenues il y a moins que le seuil.
     * {@see self::expire()} rejuge chacune sous verrou.
     */
    private function getEligibleBookings(Agency $agency, int $limit): Collection
    {
        $query = Booking::with(['customer.user', 'property.owner', 'agency.primaryAdmin', 'createdBy']);
        $heures = $this->getExpiryThresholdHours($agency);

        return $query
            ->where(fn (Builder $q) => $q
                ->where(fn (Builder $seuil) => app(TempsDeMaintenance::class)->whereEchue($seuil, 'created_at', $heures))
                ->orWhere(fn (Builder $sejour) => $this->whereArriveePassee($sejour)))
            ->whereDoesntHave('counterOffers', fn (Builder $q) => $q->closeApres(now()->subHours($heures)))
            ->whereDoesntHave('dossierItems', fn (Builder $q) => $q->tientApres(now()->subHours($heures)))
            ->whereNot(fn (Builder $q) => $q
                ->where('kind', BookingKind::Offer->value)
                ->whereNotNull('offer_expires_at')
                ->whereNotNull('expires_at'))
            ->where('agency_id', $agency->id)
            ->where('status', BookingStatus::Pending)
            ->whereNull('expired_at')
            ->limit($limit)
            ->get();
    }

    /**
     * Check if a booking can be expired.
     */
    public function canBeExpired(Booking $booking): bool
    {
        return $booking->status === BookingStatus::Pending
            && $booking->expired_at === null;
    }

    /**
     * Expire a single booking (auto).
     */
    private function expireBooking(Booking $booking): bool
    {
        return $this->expire($booking, self::REASON_AUTO);
    }

    /**
     * Log the expiration to ActivityLog.
     */
    private function logExpiration(Booking $booking, string $reason, ?int $userId = null): void
    {
        activity()
            ->performedOn($booking)
            ->causedBy($userId ? User::find($userId) : null)
            ->withProperties([
                'booking_id' => $booking->id,
                'reason' => $reason,
                'previous_status' => BookingStatus::Pending->value,
                'new_status' => BookingStatus::Expired->value,
            ])
            ->event('booking_expired')
            ->log('booking_expired');
    }

    /**
     * Send notifications to tenant and agent.
     */
    private function sendNotifications(Booking $booking): void
    {
        // Notify tenant (customer) - in-app + email
        if ($booking->customer && $booking->customer->user) {
            $booking->customer->user->notify(new BookingExpiredNotification($booking, 'tenant'));
        }

        // TCK-1724 (P160.04, délégué 2026-10-22) — l'avis `agent` part à l'équipe que la demande et
        // l'annulation préviennent (`BookingStakeholders::for`), moins le client, qui a le sien. Le
        // bailleur y est, et garde donc l'avis qu'il recevait. Les replis ne servent qu'à défaut.
        $customerId = $booking->customer?->user_id;
        $team = app(BookingStakeholders::class)->for($booking)
            ->reject(fn (User $user) => $customerId !== null && (int) $user->id === (int) $customerId);
        if ($team->isEmpty()) {
            $team = $this->resolveFallbackAgents($booking);
        }

        foreach ($team as $member) {
            $member->notify(new BookingExpiredNotification($booking, 'agent'));
        }
    }

    /**
     * Les replis de l'avis `agent` quand l'équipe de la réservation est vide (TCK-1316 AC3) :
     * l'auteur s'il est agent de l'agence, puis l'admin principal. Le créateur du bien, qui venait
     * en tête, est désormais dans l'équipe ({@see BookingStakeholders::for()}).
     *
     * TCK-2187 (P225.02) — l'admin principal s'il est joignable, sinon les admins joignables de
     * l'agence ({@see AdminsDeLAgence::principalSinonDestinataires()}).
     *
     * @return Collection<int, User>
     */
    private function resolveFallbackAgents(Booking $booking): Collection
    {
        // Fall back to the booking creator if they have an active agent
        // profile in the booking's agency (TCK-278 — rôle = profil).
        $bookingAgencyId = $booking->agency_id
            ?? $booking->property?->agency_id;
        if ($booking->createdBy
            && $bookingAgencyId !== null
            && $booking->createdBy->isAgentAt((int) $bookingAgencyId)) {
            return collect([$booking->createdBy]);
        }

        return AdminsDeLAgence::principalSinonDestinataires($booking->agency);
    }
}
