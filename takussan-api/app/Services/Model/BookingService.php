<?php

namespace App\Services\Model;

use App\Domain\Notifications\NotificationCode;
use App\Events\Booking\BookingClosed;
use App\Events\Booking\BookingRequested;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingRejectionReason;
use App\Models\Enums\BookingSource;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CancellationBy;
use App\Models\Enums\Currency;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Policies\BookingPolicy;
use App\Services\Booking\AvisAuClientSansCompte;
use App\Services\Booking\BookingConditions;
use App\Services\Booking\BookingExpirationService;
use App\Services\Booking\BookingGuarantorService;
use App\Services\Booking\BookingNotificationParams;
use App\Services\Booking\BookingQuote;
use App\Services\Booking\BookingStakeholders;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Booking\PropertyAvailabilityService;
use App\Services\Crm\AcceptanceStageChange;
use App\Services\Lease\BauxEnCours;
use App\Services\Lecture\ClientCite;
use App\Services\Lecture\ReservationsLisibles;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\ContactDeLAgenceDuBien;
use App\Support\FinInclusive;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BookingService
{
    public function __construct(
        protected NotificationService $notifications,
        protected BookingQuote $quotes,
        protected CustomerService $customers,
        protected PropertyAvailabilityService $availability,
        protected BookingExpirationService $expirations,
    ) {}

    /** @var array<int,PropertyStatus> */
    protected const UNBOOKABLE_STATUSES = [
        PropertyStatus::Sold,
        PropertyStatus::Rented,
        PropertyStatus::Draft,
        PropertyStatus::Archived,
        PropertyStatus::UnderMaintenance,
        PropertyStatus::Unavailable,
    ];

    /**
     * Validate that the property is bookable, the acting user is allowed,
     * then create the booking.
     *
     * @param  array<string,mixed>  $data
     */
    public function create(Property $property, User $user, array $data): Booking
    {
        // TCK-587 (ADR-0031) — le PERSONNEL de l'agence du bien. La clause « même agence » valait
        // pour un autre bailleur de l'agence : il réservait un bien privé ou non publié, sans
        // client. Il suit désormais le chemin du client. Le disjoint `$property->user_id ===
        // $user->id` était mort : le propriétaire est refusé plus bas.
        // TCK-2579 — la règle est lue dans `BookingPolicy::recordForCustomer`, que
        // `StoreBookingRequest::authorize()` lit aussi : une seule définition du « personnel ».
        $isStaff = app(BookingPolicy::class)->recordForCustomer($user, $property);
        // TCK-4090 (P339.03) — l'agent qui a saisi le bien n'en est pas le bailleur : il réserve pour un client.
        $isOwner = $property->user_id === $user->id && ! $user->agitEnConsole()
            && (! $isStaff || BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property));

        // TCK-2874 (ADR-0110 § 6) — l'origine : `staff` pour le personnel, quoi qu'il envoie ; sinon
        // l'indice `via` du tunnel (`invitation`), qui ne donne aucun droit et ne change qu'un libellé.
        $source = $isStaff ? BookingSource::Staff : BookingSource::fromVia($data['via'] ?? null);
        unset($data['via']);

        // TCK-1066 (P62.02) — la visibilité AVANT l'état, pour qui n'est ni du personnel ni le
        // propriétaire : un brouillon tiers rendait 422 là où un bien privé rendait 403, et
        // l'appelant apprenait l'état d'un bien qu'il ne voit pas. Même réponse qu'un bien absent
        // (`BookingController::store()`).
        if (! $isStaff && ! $isOwner) {
            abort_code_unless(
                Property::query()->where('id', $property->id)->public()->exists(),
                403,
                'booking.property_unavailable'
            );
        }

        abort_code_if(
            in_array($property->status, self::UNBOOKABLE_STATUSES, true),
            422,
            'booking.property_unavailable'
        );

        // Owners cannot book their own property (admins can still act on their behalf).
        abort_code_if($isOwner, 403, 'booking.own_property');

        // TCK-2579 (ADR-0102) — la nature est celle du BIEN. Une candidature ou une offre saisie
        // doit être celle que le bien donne ; un `stay` (ou rien) suit la règle d'avant : devis,
        // nuits, prix affiché — un séjour demandé sur un bien au mois y est refusé par le devis.
        $kind = BookingKind::forProperty($property);
        $asked = isset($data['kind']) ? BookingKind::from($data['kind']) : null;
        unset($data['kind']);
        $recorded = $asked === BookingKind::Application || $asked === BookingKind::Offer;
        // `StoreBookingRequest::authorize()` l'a déjà refusé : défense pour un appelant hors HTTP.
        abort_unless(! $recorded || $isStaff, 403);
        abort_code_if($recorded && $asked !== $kind, 422, 'booking.kind_mismatch');
        // TCK-2870 (ADR-0110 § 1) — une nature n'écrit que ses champs : un champ d'une autre nature
        // est refusé, pas ignoré. Hors saisie du personnel, la règle du séjour (aucune condition).
        BookingConditions::refuseForeignFields($recorded ? $kind : BookingKind::Stay, $data);

        // TCK-2579 (ADR-0102 §2) — une réservation saisie par le personnel a TOUJOURS un client :
        // sans `customer_id`, elle naissait sans client (l'ancienne branche « personnel » de
        // `elseif (! $isStaff)`). Après les refus de visibilité, d'état et de propriété.
        abort_code_if($isStaff && empty($data['customer_id']), 422, 'booking.customer_required');

        $isBookingForSelf = false;
        $resoudreLeClient = false;
        if (! empty($data['customer_id'])) {
            // TCK-1066 (P62.02) — un client absent tombe dans le même refus qu'un client tiers.
            $customer = Customer::query()->find((int) $data['customer_id']);
            $isBookingForSelf = $customer && $customer->user_id === $user->id;
            // Vérification adverse de TCK-530 — `$isStaff` laissait un membre de l'agence du bien
            // réserver au nom de N'IMPORTE QUEL client, y compris celui d'une autre agence. Le
            // client doit être dans le périmètre de l'émetteur (`CustomerPolicy::view` : agence
            // active, client qu'il a ajouté, super-admin), ou être l'émetteur lui-même.
            // TCK-3697 (P309.04) — ou être le client de la visite ou de la candidature citée, que l'émetteur lit.
            // TCK-2285 (P226.01) — hors réservation pour soi, une fiche de l'agence du bien quand il en
            // a une : `view` admettait la fiche de A que l'agent de A et de B avait ajoutée.
            abort_code_unless($isBookingForSelf || ($customer
                && ($user->can('view', $customer) || ClientCite::dansLaSuiteDe($user, $customer, $data))
                && ContactDeLAgenceDuBien::client($customer, $property->agency_id)), 403, 'booking.customer_unavailable');
        } elseif (! $isStaff) {
            // TCK-530 — le tunnel public n'envoie pas de `customer_id` : sans cette résolution,
            // un client ne pouvait JAMAIS réserver par lui (403). Même geste que
            // `PublicPropertyController::bookingRequest()`.
            //
            // P213.03 (TCK-2199) — la fiche se résout APRÈS les gardes, dans la transaction, après
            // `assertAvailable` : résolue ici, une demande refusée en 422 (montant, nuits prises)
            // laissait au demandeur une fiche créée ou rattachée.
            $resoudreLeClient = true;
            $isBookingForSelf = true;
        }

        abort_unless($isStaff || $isBookingForSelf, 403);
        $data = Arr::except($data, ClientCite::CHAMPS);

        // TCK-2893 (ADR-0110 § 3) — le garant facultatif n'est pas une colonne : rattaché après la
        // création, dans la même transaction (`refuseForeignFields` l'a déjà refusé à un séjour).
        $garant = ! empty($data['guarantor']) ? (array) $data['guarantor'] : null;
        unset($data['guarantor']);

        if ($recorded) {
            // TCK-2579 — ni devis ni nuits : le montant est celui du client.
            $data = array_merge($data, $this->recordedTerms($property, $kind, $data));
        } else {
            // TCK-1065 (P80.02) — le nombre de voyageurs, sous la forme qu'écrit aussi
            // `PublicPropertyController::bookingRequest()`.
            // TCK-2892 (ADR-0110 § 1) — en colonne (`guests`) ; `metadata.guests` reste écrit et n'est
            // plus lu.
            if (isset($data['guests'])) {
                $data['guests'] = (int) $data['guests'];
                $data['metadata'] = ['guests' => $data['guests']];
            } else {
                unset($data['guests']);
            }

            // Montants ET devise viennent du bien : la devise n'est plus le défaut XOF (TCK-530).
            $data = array_merge($data, $this->pricedAmounts($property, $data));
        }
        $data['kind'] = $kind->value;

        // TCK-596 — une demande sur des nuits déjà confirmées est refusée dès la demande, sous le
        // verrou de la ligne du bien que `confirm` prend aussi.
        $booking = DB::transaction(function () use ($property, $user, $data, $resoudreLeClient, $recorded, $garant, $source): Booking {
            Property::query()->whereKey($property->getKey())->lockForUpdate()->first();
            // TCK-2579 (ADR-0102 §3) — une candidature ou une offre ne bloque aucune nuit et ne
            // passe pas par la disponibilité : seul le séjour y est soumis.
            if (! $recorded) {
                $this->availability->assertAvailable($property, $data['start_date'] ?? null, $data['end_date'] ?? null);
            }

            // Verrous dans l'ordre `properties` puis `users` (`findOrCreateFromUser`), comme le tunnel public.
            if ($resoudreLeClient) {
                $data['customer_id'] = $this->customers->findOrCreateFromUser($user, $property)->id;
            }

            $booking = Booking::create(array_merge($data, [
                'reference_number' => ReferenceNumberGenerator::booking(),
                'source' => $source->value, // TCK-2874
                'created_by_id' => $user->id,
                'agency_id' => $property->agency_id,
                'status' => BookingStatus::Pending->value,
                'expires_at' => $data['expires_at'] ?? $this->expirations->echeanceParDefaut($property->agency),
            ]));

            // TCK-2893 — après tous les refus : un 422 ne laisse ni réservation ni fiche de garant.
            if ($garant !== null) {
                app(BookingGuarantorService::class)->attach($booking, $garant, $user);
            }

            return $booking;
        });

        // TCK-596 — prévenir qui doit traiter la demande (bailleur, personnel, agent du bien) est
        // le rôle de `NotifyOnBookingRequested`, partagé avec la demande publique : ici, le seul
        // bailleur l'était, et jamais l'agent du bien.
        BookingRequested::dispatch($booking, $user->id);

        return $booking;
    }

    /**
     * TCK-530 — le montant est celui du SERVEUR ; un montant client qui en diffère est refusé
     * (422), jamais remplacé en silence : celui qui l'envoie croit réserver à ce prix-là, et
     * l'enregistrer à un autre serait un engagement qu'il n'a pas vu. Le tunnel n'envoie aucun
     * montant — il n'est donc jamais concerné par ce refus.
     *
     * Même règle pour `currency` : les montants sont calculés dans la devise du bien, une autre
     * devise envoyée est refusée.
     *
     * @param  array<string,mixed>  $data
     * @return array{total_amount: string, deposit_amount: string, currency: string}
     */
    protected function pricedAmounts(Property $property, array $data): array
    {
        $quote = $this->quotes->for(
            $property,
            isset($data['start_date']) ? Carbon::parse($data['start_date']) : null,
            isset($data['end_date']) ? Carbon::parse($data['end_date']) : null,
        );

        $mismatched = [];
        foreach (['total_amount', 'deposit_amount'] as $field) {
            if (isset($data[$field]) && ! BookingQuote::sameAmount((string) $data[$field], $quote[$field])) {
                $mismatched[$field] = [__('bookings.'.BookingQuote::CODE_AMOUNT_MISMATCH)];
            }
        }
        if (isset($data['currency']) && $data['currency'] !== $quote['currency']->value) {
            $mismatched['currency'] = [__('bookings.'.BookingQuote::CODE_CURRENCY_MISMATCH)];
        }
        if ($mismatched !== []) {
            throw ValidationException::withMessages($mismatched);
        }

        return ['currency' => $quote['currency']->value] + $quote;
    }

    /**
     * TCK-2579 (ADR-0102 §3) — les termes d'une candidature ou d'une offre saisie par le personnel.
     *
     * - montant : celui que le client propose — une offre le DIT (requis, > 0), une candidature
     *   reprend le loyer du bien à défaut ; aucun acompte ;
     * - `list_price_at_booking` : le prix ou le loyer affiché à cet instant ;
     * - dates : l'entrée d'une candidature (`start_date`), jamais de départ ; aucune pour une offre ;
     * - échéance : la validité de l'offre, fin de journée de Dakar (`FinInclusive`, comme le tunnel
     *   public), sinon la règle d'avant (`expires_at` envoyé, ou
     *   {@see BookingExpirationService::echeanceParDefaut()}).
     *
     * La devise est celle du bien : une autre est refusée, comme pour un séjour (TCK-530).
     *
     * @param  array<string,mixed>  $data
     * @return array<string,mixed>
     */
    protected function recordedTerms(Property $property, BookingKind $kind, array $data): array
    {
        $currency = ($property->currency ?? Currency::default())->value;
        if (isset($data['currency']) && $data['currency'] !== $currency) {
            throw ValidationException::withMessages(['currency' => [__('bookings.'.BookingQuote::CODE_CURRENCY_MISMATCH)]]);
        }

        $listPrice = $property->price !== null ? (string) $property->price : null;
        $offerExpiresAt = $kind === BookingKind::Offer ? ($data['offer_expires_at'] ?? null) : null;

        return [
            'total_amount' => isset($data['total_amount']) ? (string) $data['total_amount'] : ($listPrice ?? '0'),
            'deposit_amount' => null,
            'currency' => $currency,
            'list_price_at_booking' => $listPrice,
            'start_date' => $kind === BookingKind::Application ? ($data['start_date'] ?? null) : null,
            'end_date' => null,
            'offer_expires_at' => $offerExpiresAt,
            'expires_at' => $offerExpiresAt !== null ? FinInclusive::de($offerExpiresAt) : ($data['expires_at'] ?? null),
        ] + $this->conditionsFor($property, $kind, $data, $listPrice);
    }

    /**
     * TCK-2870 (ADR-0110 § 1) — durée et renouvellement, ou financement, délai et conditions ; pour
     * une candidature, l'instantané du bien calculé sur SON montant.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function conditionsFor(Property $property, BookingKind $kind, array $data, ?string $listPrice): array
    {
        $amount = isset($data['total_amount']) ? (string) $data['total_amount'] : ($listPrice ?? '0');

        return BookingConditions::columnsFor($kind, $property, $amount, $data);
    }

    public function confirm(Booking $booking): Booking
    {
        // TCK-3007 — l'état que `abilities.confirm` juge (`GestesDeLaReservation`), relu ici.
        abort_code_unless(
            GestesDeLaReservation::decidable($booking),
            422,
            'booking.not_pending_confirm'
        );

        // Serialize confirmations on the same property: without a lock two
        // concurrent confirmations of overlapping ranges can both pass the
        // existence check and both commit Confirmed → a double-booking. We take
        // a row lock on the parent property so confirmations queue, then
        // re-assert state under the lock.
        $booking = DB::transaction(function () use ($booking) {
            Property::query()->whereKey($booking->property_id)->lockForUpdate()->first();
            // TCK-596 — la ligne de la réservation aussi : l'expiration la verrouille
            // (`BookingExpirationService::expire`), et une confirmation relue avant qu'une
            // expiration ne valide écrasait `expired` par `confirmed`.
            Booking::query()->whereKey($booking->getKey())->lockForUpdate()->first();

            $booking->refresh();
            abort_code_unless(
                GestesDeLaReservation::decidable($booking),
                422,
                'booking.not_pending_confirm'
            );

            // TCK-3007 — les conflits qu'`abilities.confirm` juge, rejugés sous le verrou du bien.
            $conflit = app(GestesDeLaReservation::class)->conflitALaConfirmation($booking);
            if ($conflit !== null) {
                abort_code($conflit[0], $conflit[1]);
            }

            $booking->update([
                'status' => BookingStatus::Confirmed,
                'confirmed_at' => now(),
            ]);

            // TCK-2874 (ADR-0110 § 8) — accepter une candidature ou une offre passe la fiche en
            // Négociation (depuis Prospect ou Qualifié), journalisé, avec un retour possible 24 h.
            AcceptanceStageChange::advance($booking);

            return $booking->refresh();
        });

        // TCK-2961 (ADR-0128 § 3) — la réservation confirmée parle dans sa salle, transmise d'abord au
        // contact principal actuel ; après le COMMIT (l'acceptation d'une contre-offre appelle ceci dans
        // sa transaction). Aucun geste attendu.
        app(FilDeLObjet::class)->parler($booking, 'booking.confirmed');

        $customer = $booking->customer?->user;
        if ($customer) {
            $this->notifyBooking($customer, NotificationCode::BookingConfirmed, $booking);
        } else {
            app(AvisAuClientSansCompte::class)->envoyer($booking, NotificationCode::BookingConfirmed);
        }

        return $booking;
    }

    /**
     * TCK-2874 (ADR-0110 § 7) — `$code` et `$message` partent au client dans `booking.rejected`,
     * la précision telle quelle. `cancellation_reason` garde le motif en mots (`reason`, ce que la
     * feuille de décision compose), ou à défaut la précision ; le code et la précision restent aussi
     * dans `metadata.rejection`.
     */
    public function reject(Booking $booking, ?string $reason = null, ?User $by = null, ?BookingRejectionReason $code = null, ?string $message = null): Booking
    {
        $message = is_string($message) && trim($message) !== '' ? trim($message) : null;
        $reason = is_string($reason) && trim($reason) !== '' ? $reason : $message;

        // VERIF-596 m2 (même défaut que `cancel`) — sous le verrou de la ligne, relue : un refus lu
        // avant qu'une expiration ne valide écrasait `expired` et fermait la réservation deux fois.
        $booking = DB::transaction(function () use ($booking, $reason, $code, $message): Booking {
            /** @var Booking $locked */
            $locked = Booking::query()->whereKey($booking->getKey())->lockForUpdate()->firstOrFail();
            abort_code_unless(
                GestesDeLaReservation::decidable($locked),
                422,
                'booking.not_pending_reject'
            );

            $locked->update([
                'status' => BookingStatus::Rejected,
                'cancelled_at' => now(),
                'cancellation_reason' => $reason,
                // TCK-2874 — le motif codé reste écrit sur la réservation, même sans motif en mots.
                ...($code !== null || $message !== null ? ['metadata' => array_merge($locked->metadata ?? [], ['rejection' => array_filter(
                    ['reason_code' => $code?->value, 'message' => $message],
                    fn ($v) => $v !== null,
                )])] : []),
            ]);
            // TCK-2152 (P200.01) — un checkout encore ouvert ne soldera plus une réservation close.
            $locked->cancelPendingPayments();

            return $locked->refresh();
        });

        $customer = $booking->customer?->user;
        if ($customer) {
            // TCK-2874 — le motif codé et la précision, en paramètres facultatifs du refus.
            $this->notifyBooking($customer, NotificationCode::BookingRejected, $booking, array_filter([
                'reason_code' => $code?->value,
                'message' => $message,
            ], fn ($v) => $v !== null));
        } else {
            // TCK-3619 — sans compte, par SMS : le motif codé, jamais la précision libre du personnel.
            app(AvisAuClientSansCompte::class)->envoyer($booking, NotificationCode::BookingRejected, $code !== null ? ['contact_reason' => $code->value] : []);
        }

        // TCK-596 — un acompte encaissé sur une demande refusée devient une tâche.
        BookingClosed::dispatch($booking, BookingClosed::REASON_REJECTED, $by?->id);

        return $booking;
    }

    /**
     * TCK-2747 — les baux du bien qui occupent le logement au début demandé par `$booking`, hors ceux
     * de son client (la règle de `GestesDeLaReservation::conflitALaConfirmation()`). Public : le jeu de démo s'en
     * sert pour ne pas laisser de candidature acceptée sur un bien loué (`LeaseSeeder`).
     *
     * @return Builder<Lease>
     */
    public static function bauxQuiOccupent(Booking $booking): Builder
    {
        $debut = $booking->start_date?->toDateString();
        $fin = BauxEnCours::FIN_EFFECTIVE_SQL;

        return Lease::query()
            ->where('property_id', $booking->property_id)
            ->whereIn('status', [
                LeaseStatus::Draft->value,
                LeaseStatus::PendingSignature->value,
                LeaseStatus::Active->value,
                LeaseStatus::Terminating->value,
            ])
            ->where(fn ($q) => $q->whereNull('tenant_id')->orWhere('tenant_id', '!=', $booking->customer_id))
            ->when($debut !== null, fn ($q) => $q->where(fn ($q) => $q
                ->whereRaw("({$fin}) IS NULL")
                ->orWhereRaw("({$fin}) >= ?", [$debut])));
    }

    public function cancel(Booking $booking, User $user, ?string $reason = null): Booking
    {
        // VERIF-596 m2 — le contrôle terminal se fait sous le verrou de la ligne, relue : une
        // annulation lue avant qu'une expiration ne valide écrasait `expired` par `cancelled`, et la
        // réservation était fermée deux fois (`BookingClosed` expiré PUIS annulé, deux avis).
        $booking = DB::transaction(function () use ($booking, $user, $reason): Booking {
            /** @var Booking $locked */
            $locked = Booking::query()->whereKey($booking->getKey())->lockForUpdate()->firstOrFail();
            // TCK-1301 (P115.01, décision du porteur) — un séjour commencé ne s'annule plus : une
            // réservation `confirmed` dont le premier jour est arrivé reste au calendrier, et passe
            // `completed` au lendemain de sa fin (`CompleteEndedBookingsJob`). Son annulation
            // ouvrait une tâche de remboursement de l'acompte d'un séjour mené.
            // TCK-3007 — la règle vit dans `GestesDeLaReservation::annulable`, que `abilities.cancel` lit.
            abort_code_unless(GestesDeLaReservation::annulable($locked), 422, 'booking.cannot_cancel');

            $property = ReservationsLisibles::bien($locked);
            if ($user->id === $locked->customer?->user_id) {
                $by = CancellationBy::Customer;
            } elseif ($property && BailleurDuBien::est($user, $property->user_id, $locked->agency_id ?? $property->agency_id, $property)) {
                // TCK-1726 (P160.06) — l'agent qui a saisi le bien annule au titre du personnel.
                $by = CancellationBy::Owner;
            } else {
                $by = CancellationBy::Agent;
            }

            $locked->update([
                'status' => BookingStatus::Cancelled,
                'cancelled_at' => now(),
                'cancellation_by' => $by,
                'cancellation_reason' => $reason,
                // TCK-4026 — un motif de l'agence ou du bailleur se partage avec le client, que la feuille en prévient.
                ...($by !== CancellationBy::Customer && trim((string) $reason) !== ''
                    ? ['metadata' => array_merge($locked->metadata ?? [], [Booking::MOTIF_PARTAGE => true])] : []),
            ]);
            // TCK-2152 (P200.01) — un checkout encore ouvert ne soldera plus une réservation close.
            $locked->cancelPendingPayments();

            return $locked->refresh();
        });

        // TCK-596 — l'annulation prévient toutes les parties prenantes MOINS son auteur
        // (`NotifyOnBookingCancelled`), et un acompte encaissé ouvre une tâche
        // (`OpenBookingRefundTask`). Seul le client était prévenu, même quand il annulait lui-même.
        BookingClosed::dispatch($booking, BookingClosed::REASON_CANCELLED, $user->id);

        return $booking;
    }

    /** TCK-588 (ADR-0032) — une notification de réservation, rendue dans la langue de son destinataire. */
    /** @param  array<string, mixed>  $extra  TCK-2874 — paramètres facultatifs du code (`optionalParams`). */
    /**
     * P351.05 — la demande est tranchée : les personnes de l'annulation l'apprennent ({@see BookingStakeholders}), moins l'auteur
     * et moins le client, qui a son avis. Appelée par le geste seul : ni la contre-offre que le client accepte, ni la
     * candidature qu'un bail écarte ne passent ici. Aucun repli vers les administrateurs.
     */
    public function prevenirDeLaDecision(Booking $booking, User $by, NotificationCode $code, ?BookingRejectionReason $motif = null): void
    {
        $params = BookingNotificationParams::for($booking, $code) + ($code === NotificationCode::BookingRejectedStakeholder ? ['reason_code' => $motif?->value] : []);
        foreach (app(BookingStakeholders::class)->for($booking) as $personne) {
            if (! $personne->is($by) && $personne->id !== $booking->customer?->user_id) {
                $this->notifications->send($personne, $code, $params, BookingNotificationParams::target($booking));
            }
        }
    }

    private function notifyBooking(User $to, NotificationCode $code, Booking $booking, array $extra = []): void
    {
        $this->notifications->send($to, $code, BookingNotificationParams::for($booking, $code) + array_intersect_key($extra, $code->optionalParams()), BookingNotificationParams::target($booking));
    }
}
