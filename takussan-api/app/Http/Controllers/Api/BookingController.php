<?php

namespace App\Http\Controllers\Api;

use App\Domain\Notifications\NotificationCode;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\CancelBookingRequest;
use App\Http\Requests\Api\RejectBookingRequest;
use App\Http\Requests\Api\StoreBookingRequest;
use App\Http\Resources\BookingResource;
use App\Http\Resources\CustomerResource;
use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingRejectionReason;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Property;
use App\Services\Booking\BookingCustomerFacts;
use App\Services\Booking\BookingDossierService;
use App\Services\Booking\BookingGuarantorFacts;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Lecture\ReservationsLisibles;
use App\Services\Model\BookingService;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BookingController extends Controller
{
    public function __construct(protected BookingService $bookings) {}

    /** TCK-2579 — les colonnes de l'auteur que `created_by` lit : le nom, jamais une coordonnée. */
    private const AUTEUR = 'id,first_name,last_name,username';

    public function index(Request $request): JsonResponse
    {
        // TCK-2579 — `createdBy` (le nom de l'auteur, `created_by`), en une requête pour la page.
        // TCK-3006 (ADR-0138) — la règle de la fiche, en SQL : `ReservationsLisibles`.
        $base = ReservationsLisibles::restreindre(
            // TCK-2873 — `latestCounterOffer` : `counter_offer` et `awaiting`, en une requête pour la page.
            // TCK-3853 — `piecesDemandees` : `response_deadline`, de même.
            Booking::query()->with(['property.address', 'property.media', 'customer', 'agency', 'createdBy:'.self::AUTEUR, 'latestCounterOffer', 'piecesDemandees']),
            $request->user(),
        );

        $paginator = Booking::buildQuery($base, $request)
            ->defaultSort('-created_at')
            // TCK-2879 — `amount_paid` : ce que le client a déjà réglé, en une sous-requête pour la page,
            // compté comme `BookingPaymentService::dueFromCustomer` (ni caution ni « autre ») — la carte
            // de « Mes réservations » en dérive l'acompte ou le solde dû sans lire les paiements.
            // Après `buildQuery` : un sparse fieldset remplace les colonnes, la somme s'y ajoute.
            ->withSum(['payments as amount_paid' => fn (Builder $q) => $q
                ->where('status', PaymentStatus::Paid->value)
                ->whereNotIn('payment_type', [BookingPaymentType::SecurityDeposit->value, BookingPaymentType::Other->value]),
            ], 'amount')
            ->paginate();

        // TCK-2593 — `visits_on_property` de la page, en une requête.
        BookingCustomerFacts::prime($request, $paginator->getCollection());
        // TCK-2872 — la complétude du dossier de la page, en une requête.
        app(BookingDossierService::class)->prime($request, $paginator->getCollection());
        // TCK-2893 — garants et revenus de la page, au seul personnel.
        BookingGuarantorFacts::prime($request, $paginator->getCollection());

        // TCK-4104 — la fiche « jugeable » des clients de la page, en une requête : chaque ligne relisait la sienne.
        CustomerResource::primeFiches($request, $paginator->getCollection()->pluck('customer')->filter());

        // P257.12 (TCK-3135, ADR-0139 § 5) — une liste ne porte les gestes que demandés, jugés pour toute la page.
        $gestes = in_array('abilities', array_map('trim', explode(',', ParametreUnique::chaine($request, 'include') ?? '')), true)
            ? app(GestesDeLaReservation::class)->pourLaPage($request->user(), $paginator->getCollection()->map(fn (Booking $b): int => (int) $b->id)->all())
            : [];
        $lignes = BookingResource::collection($paginator);
        $lignes->collection->each(fn (BookingResource $ligne) => $ligne->avecGestesDeLaListe($gestes[(int) $ligne->resource->id] ?? null));

        return $this->paginated($paginator, $lignes->toArray($request));
    }

    /**
     * TCK-2593 — `GET /api/bookings/counts` : un compte par nature × statut, toutes les cases
     * présentes (0 comprises). Même portée que l'index ({@see ReservationsLisibles}) et MÊMES filtres
     * (`Booking::buildQuery`, donc `managed_by`, `search`, `property_id`… et le 400 d'un filtre
     * inconnu) : chaque case égale le `meta.total` de l'index filtré sur cette nature et ce
     * statut. Une seule requête groupée ; tri, pagination et `include` n'y ont aucun effet.
     */
    public function counts(Request $request): JsonResponse
    {
        $rows = Booking::buildQuery(ReservationsLisibles::restreindre(Booking::query(), $request->user()), $request)
            ->getEloquentBuilder()
            ->toBase()
            ->reorder()
            ->select(['bookings.kind', 'bookings.status'])
            ->selectRaw('count(*) as n')
            ->groupBy('bookings.kind', 'bookings.status')
            ->get();

        $counts = [];
        foreach (BookingKind::cases() as $kind) {
            foreach (BookingStatus::cases() as $status) {
                $counts[$kind->value][$status->value] = 0;
            }
        }
        foreach ($rows as $row) {
            if (isset($counts[$row->kind][$row->status])) {
                $counts[$row->kind][$row->status] = (int) $row->n;
            }
        }

        return $this->json(['data' => $counts]);
    }

    public function store(StoreBookingRequest $request): JsonResponse
    {
        $data = $request->validatedAvecInstants();

        // TCK-1066 (P62.02) — un bien absent reçoit le refus d'un bien que l'appelant ne voit pas.
        $property = Property::query()->find((int) $data['property_id']);
        abort_code_if($property === null, 403, 'booking.property_unavailable');
        $booking = $this->bookings->create($property, $request->user(), $data);

        return $this->json(['data' => $this->presenter($request, $booking)], 201);
    }

    public function show(Request $request, Booking $booking): JsonResponse
    {
        $this->authorize('view', $booking);

        return $this->json(['data' => $this->presenter($request, $booking)]);
    }

    public function confirm(Request $request, Booking $booking): JsonResponse
    {
        // TCK-587 — `validate` : `bookings.validate` pour le personnel (`BookingPolicy`).
        $this->authorize('validate', $booking);
        $booking = $this->bookings->confirm($booking);
        $this->bookings->prevenirDeLaDecision($booking, $request->user(), NotificationCode::BookingConfirmedStakeholder);

        return $this->json(['data' => $this->presenter($request, $booking)]);
    }

    public function cancel(CancelBookingRequest $request, Booking $booking): JsonResponse
    {

        $data = $request->validated();

        $booking = $this->bookings->cancel($booking, $request->user(), $data['reason'] ?? null);

        return $this->json(['data' => $this->presenter($request, $booking)]);
    }

    public function reject(RejectBookingRequest $request, Booking $booking): JsonResponse
    {

        $data = $request->validated();

        // TCK-2874 (ADR-0110 § 7) — le motif codé et la précision partent au client.
        $motif = isset($data['reason_code']) ? BookingRejectionReason::from($data['reason_code']) : null;
        $booking = $this->bookings->reject($booking, $data['reason'] ?? null, $request->user(), $motif, $data['message'] ?? null);
        $this->bookings->prevenirDeLaDecision($booking, $request->user(), NotificationCode::BookingRejectedStakeholder, $motif);

        return $this->json(['data' => $this->presenter($request, $booking)]);
    }

    /**
     * TCK-2893 (ADR-0110 § 4, ADR-0070 § 5) — le revenu déclaré EN CLAIR, en nombre : l'admin de
     * l'agence de la réservation seul (`BookingPolicy::viewSensitive`), sous step-up
     * (`ProtectedActions::STEP_UP`, refusé sous impersonation), journalisé (surface
     * `booking_sensitive`, rattachée à l'agence de la réservation).
     */
    public function sensitive(Request $request, Booking $booking, PersonalDataAccessLogger $accessLog): JsonResponse
    {
        $this->authorize('viewSensitive', $booking);

        $accessLog->record(
            $request->user(),
            $booking,
            PersonalDataAccessLogger::SURFACE_BOOKING_SENSITIVE,
            $booking->agency_id !== null ? (int) $booking->agency_id : null,
        );

        return $this->json([
            'data' => [
                'id' => $booking->id,
                'declared_monthly_income' => $booking->declared_monthly_income !== null ? (float) $booking->declared_monthly_income : null,
            ],
        ]);
    }

    /**
     * TCK-2873 — la même présentation, pour les gestes de la contre-offre
     * (`BookingCounterOfferController`) : une seule forme de réservation écrite.
     *
     * @return array<string, mixed>
     */
    public function presentFor(Request $request, Booking $booking): array
    {
        return $this->presenter($request, $booking);
    }

    /**
     * ADR-0071 (TCK-1509, P95.03) — le seul chemin de présentation d'une réservation : le `show`
     * et les écritures (`store`, `confirm`, `cancel`, `reject`) rendent la même forme. Chaque
     * auteur d'une écriture est lecteur du `show` (`BookingPolicy` : créateur, bailleur, personnel
     * de l'agence, client), donc rien n'est montré à qui ne le lisait pas déjà.
     *
     * @return array<string, mixed>
     */
    private function presenter(Request $request, Booking $booking): array
    {
        // TCK-2873 — et la dernière contre-offre.
        $booking->load(['property.address', 'customer', 'payments', 'createdBy:'.self::AUTEUR, 'latestCounterOffer']);
        // TCK-2593 — `visits_on_property`, comme à la liste.
        BookingCustomerFacts::prime($request, [$booking]);
        // TCK-2872 — et la complétude du dossier.
        app(BookingDossierService::class)->prime($request, [$booking]);
        // TCK-2893 — et les garants et revenus.
        BookingGuarantorFacts::prime($request, [$booking]);

        // TCK-2958 — et les gestes du lecteur (`abilities`), que la carte du fil relit aussi.
        // TCK-3007 — `abilities.refund` remplace `can_refund` (TCK-596), dont la fiche était le seul lecteur.
        return BookingResource::make($booking)->avecGestes($request->user())->avecPagePublique()->resolve($request);
    }
}
