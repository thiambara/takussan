<?php

namespace App\Services\Model;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Booking\BookingClosed;
use App\Events\Lease\LeaseActivated;
use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\Currency;
use App\Models\Enums\EntryMonthBilling;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentFrequency;
use App\Models\Enums\PaymentStatus;
use App\Models\Guarantor;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Policies\BasePolicy;
use App\Rules\PersonnelDeLAgence;
use App\Services\Booking\BookingNotificationParams;
use App\Services\Lease\AvisAuxPartiesDuBail;
use App\Services\Lease\AvisDEcheancierTardif;
use App\Services\Lease\BauxEnCours;
use App\Services\Lease\CoherenceDuContrat;
use App\Services\Lease\DeviseDuBail;
use App\Services\Lease\EcheanceDuMois;
use App\Services\Lease\GestesDuBail;
use App\Services\Lease\LeaseDefaults;
use App\Services\Lease\LeaseRenewalService;
use App\Services\Lease\RepriseDuBail;
use App\Services\Lease\SejoursSousBail;
use App\Services\Lecture\ClientCite;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\ContactDeLAgenceDuBien;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LeaseService
{
    /**
     * @param  array<string,mixed>  $data
     */
    public function create(Property $property, User $user, array $data): Lease
    {
        // TCK-2906 — les contrôles et la mise en forme, partagés avec l'aperçu du contrat ({@see self::preview()}).
        [$data, $garantsRepris] = $this->prepare($property, $user, $data);

        $bail = DB::transaction(function () use ($data, $property, $user, $garantsRepris): Lease {
            // TCK-2747 — sous le verrou du bien, que `BookingService::confirm()` prend aussi : une
            // confirmation de candidature voit le brouillon né ici, ou le précède.
            // TCK-2734 (décision 7 du porteur, 2026-11-12) — le brouillon ne ferme plus rien : les
            // candidatures du bien se closent à l'ENVOI en signature ({@see self::cloreLesCandidaturesDuBien()}).
            $verrouille = Property::query()->whereKey($property->getKey())->lockForUpdate()->first();
            self::refuserUnBienFerme($verrouille ?? $property, $data); // TCK-3783 — rejugé : le bien a pu être archivé entre-temps.

            $lease = Lease::create(array_merge($data, [
                'reference_number' => ReferenceNumberGenerator::lease(),
                ...self::attributsDuBien($property, $user, $data),
            ]));

            // TCK-2894 — les garants de la candidature, au pivot du bail (trois au plus des deux côtés).
            if ($garantsRepris !== []) {
                $lease->guarantors()->attach(array_fill_keys($garantsRepris, ['role' => null]));
            }

            return $lease;
        });

        // P351.07 (ADR-0049, amendement du 2026-12-26) — le bailleur ne saisit ni l'agent ni la commission : l'agence l'apprend
        // tant que le brouillon les accepte.
        if (BailleurDuBien::faceALAgence($user, $bail)) {
            foreach (AdminsDeLAgence::destinataires($bail->agency_id) as $admin) {
                app(NotificationService::class)->send($admin, NotificationCode::LeaseCreatedByLandlord, [
                    'reference' => $bail->reference_number ?? '#'.$bail->id,
                    'property' => $property->title,
                ], NotificationTarget::of('lease', $bail->id));
            }
        }

        return $bail;
    }

    /**
     * TCK-2906 — l'aperçu du contrat (`POST /api/leases/contract-preview`) : le bail que `create()` écrirait,
     * en MÉMOIRE seulement — aucune ligne `leases`, aucun pivot, aucun média, aucun journal, aucune
     * référence consommée. Mêmes refus que la création (le bien, le locataire, le garant, la réservation,
     * les termes de commission), dans le même ordre : l'aperçu n'imprime jamais une fiche que le lecteur ne
     * pourrait pas rattacher à un bail.
     *
     * @param  array<string, mixed>  $data
     */
    public function preview(Property $property, User $user, array $data): Lease
    {
        [$data, $garantsRepris] = $this->prepare($property, $user, $data);

        $lease = new Lease(array_merge($data, self::attributsDuBien($property, $user, $data)));
        $lease->setRelation('property', $property->loadMissing('address'));
        $lease->setRelation('tenant', Customer::query()->find($data['tenant_id']));
        $lease->setRelation('landlord', $property->user_id !== null ? User::query()->find($property->user_id) : null);
        $lease->setRelation('agency', $lease->agency_id !== null ? Agency::query()->find($lease->agency_id) : null);
        $garants = array_values(array_filter([...(! empty($data['guarantor_id']) ? [(int) $data['guarantor_id']] : []), ...$garantsRepris]));
        $lease->setRelation('guarantors', Guarantor::query()->whereKey($garants)->orderBy('id')->get());

        return $lease;
    }

    /**
     * TCK-2906 — les colonnes que le bail reçoit du bien et de l'appelant, à la création comme à l'aperçu.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function attributsDuBien(Property $property, User $user, array $data): array
    {
        return [
            'landlord_id' => $property->user_id,
            'held_by_agency' => BailleurDuBien::gardeParLAgence($property),
            'agency_id' => self::agenceDuBail($property, $user),
            'status' => LeaseStatus::Draft->value,
            'payment_frequency' => $data['payment_frequency'] ?? 'monthly',
        ];
    }

    /**
     * TCK-3783 (P327.09) — pas de contrat sur un bien archivé, ni de location sur un bien vendu.
     *
     * @param  array<string, mixed>  $data
     */
    private static function refuserUnBienFerme(Property $property, array $data): void
    {
        $type = $data['type'] ?? null;
        abort_code_if(GestesDuBail::bienFerme($property, $type instanceof LeaseType ? $type : LeaseType::tryFrom((string) $type)), 422, GestesDuBail::BIEN_FERME);
    }

    /** L'agence que le bail reçoit : celle du bien, sinon celle de l'appelant. */
    public static function agenceDuBail(Property $property, User $user): ?int
    {
        $id = $property->agency_id ?? $user->agency_id;

        return $id !== null ? (int) $id : null;
    }

    /**
     * Les contrôles de la création et la forme des données, sans rien écrire (TCK-2906 : extrait de
     * `create()`, que l'aperçu du contrat rejoue).
     *
     * @param  array<string, mixed>  $data
     * @return array{0: array<string, mixed>, 1: list<int>}
     */
    private function prepare(Property $property, User $user, array $data): array
    {
        // TCK-587 (ADR-0031) — le bailleur du bien, ou le PERSONNEL de l'agence du bien tenant
        // `leases.create`. TCK-2643 — la règle vit dans `LeasePolicy::createOn()`, que lit aussi
        // `GET /api/leases/defaults` : le préremplissage juge comme la création.
        abort_unless($user->can('createOn', [Lease::class, $property]), 403);

        self::refuserUnBienFerme($property, $data);

        // TCK-3238 (P268.03) — la devise de l'agence, et aucune autre.
        $devise = DeviseDuBail::aLaCreation($data['currency'] ?? null, self::agenceDuBail($property, $user), $property);
        $data['currency'] = $devise->value;

        // TCK-587 (vérification adverse, B2) — le locataire et le garant doivent être dans le
        // périmètre de l'émetteur (`view`), comme le client d'une réservation (`BookingService`).
        // `exists:` seul laissait rattacher le contact de n'importe qui, puis lire sa fiche par
        // le bail.
        // TCK-2285 (P226.01) — et une fiche de l'agence du bien quand il en a une : `view` admet la
        // fiche de A que l'agent de A et de B a ajoutée, sur un bien de B. Même refus.
        // TCK-3695 (P309.01) — ou le client de la réservation citée, que l'émetteur lit et qui est du bien : le bailleur
        // ouvre le bail du candidat qu'il a accepté, sans lire sa fiche. TCK-3699 (P309.02) — ou, pour le bailleur du bien, un
        // client de ses réservations, de ses baux ou d'une demande convertie : ceux que `GET /api/leases/tenant-options` lui propose.
        $reservation = ! empty($data['booking_id'])
            ? Booking::query()->whereKey((int) $data['booking_id'])->where('property_id', $property->id)->first()
            : null;
        $tenant = Customer::query()->find($data['tenant_id'] ?? null);
        abort_code_unless($tenant !== null
            && ($user->can('view', $tenant) || ClientCite::parLaReservation($user, $tenant, $reservation)
                || ClientCite::duBailleur($user, $property)->whereKey($tenant->getKey())->exists())
            && ContactDeLAgenceDuBien::client($tenant, $property->agency_id), 403, 'lease.tenant_unavailable');
        abort_code_if(CoherenceDuContrat::locataireEstLeBailleur($tenant, $property->user_id), 422, 'lease.tenant_is_landlord');
        // TCK-4086 (ADR-0031, amendement du 2026-12-27) — un membre du personnel n'établit pas son propre bail.
        abort_code_if(! $user->agitEnConsole() && BasePolicy::estLeClient($user, $tenant), 403, 'lease.own_tenant');
        if (! empty($data['guarantor_id'])) {
            $guarantor = Guarantor::query()->find($data['guarantor_id']);
            abort_unless($guarantor !== null && $user->can('view', $guarantor)
                && ContactDeLAgenceDuBien::garant($guarantor, $property->agency_id), 403);
        }

        // TCK-1068 (P62.01) — la réservation d'origine doit être une réservation DU BIEN. Jugée ici,
        // après l'autorisation du bien, et non par un `exists:` du FormRequest qui répondait à tout
        // compte connecté : une réservation absente et celle d'un autre bien rendent la même erreur.
        if (! empty($data['booking_id']) && $reservation === null) {
            throw ValidationException::withMessages([
                'booking_id' => [__('validation.exists', ['attribute' => 'booking id'])],
            ]);
        }

        // P48.03 (TCK-2352, décision du porteur du 2026-10-25) — le bail tiré d'une réservation a pour
        // locataire le client de cette réservation : rien ne l'imposait, et le bail d'une candidature
        // pouvait nommer n'importe quelle fiche lisible.
        if ($reservation !== null && (int) $reservation->customer_id !== (int) $tenant->id) {
            throw ValidationException::withMessages([
                'tenant_id' => [__('errors.lease.tenant_not_booking_customer')],
            ]);
        }

        // TCK-3373 (P281.09, décision du porteur du 2026-12-24) — une candidature close ne mène plus au bail,
        // qui en reprendrait le loyer et le terme. Ni `create_lease` ni « non confirmée » : la demande en
        // attente et la candidature déjà terminée (un bail resté sans suite) y mènent, et un séjour toujours.
        // TCK-4089 — une offre close de même : le contrat de vente en reprendrait le prix refusé.
        if (in_array($reservation?->kind, [BookingKind::Application, BookingKind::Offer], true)
            && in_array($reservation->status, [BookingStatus::Cancelled, BookingStatus::Rejected, BookingStatus::Expired], true)) {
            throw ValidationException::withMessages([
                'booking_id' => [__('errors.lease.booking_closed')],
            ]);
        }

        // TCK-2894 (ADR-0110 § 10) — le bail repris d'une candidature : ce que la requête n'envoie pas
        // vient de la candidature, jamais du bien (son loyer a pu changer depuis).
        $garantsRepris = [];
        if ($reservation !== null) {
            $data = self::reprendreLaCandidature($reservation, $data);
            $garantsRepris = self::garantsRepris($reservation, $user, $property, $data);
        }

        // TCK-3620 (P304.02) — les autres termes que la requête tait viennent du bien et de l'agence, comme le formulaire
        // les préremplit : un écran qui en oublie un ne fait plus naître un bail sans pénalité ni charges.
        $data = app(LeaseDefaults::class)->remplir($data, $property, $user, $devise, $reservation?->kind);

        // TCK-595 (verif-595 B1, ADR-0049 §1-§2) — la base de commission et le négociateur sont des
        // termes du mandat de l'agence : seul son personnel les pose, sous `leases.create`. Le
        // bailleur, débiteur de la commission, ne les écrit jamais.
        $this->assertMaySetCommissionTerms($user, $property->agency_id, $data);

        self::assertUnPrixPositif($data);
        // TCK-4092 (P392.02) — le formulaire garde le prix d'une vente quand le type change : une location n'en a pas, et le
        // contrat l'imprimait au-dessus du loyer.
        if (($data['type'] ?? null) !== LeaseType::Sale->value) {
            $data['sale_price'] = null;
        }
        if (CoherenceDuContrat::saisonnierSansFin($data['type'] ?? null, $data['end_date'] ?? null)) {
            throw ValidationException::withMessages(['end_date' => [__('errors.lease.seasonal_end_required')]]);
        }

        // TCK-595 (ADR-0049 §1) — sans négociateur saisi, le créateur s'il est personnel de l'agence du
        // bien. Un bailleur qui crée son propre bail ne se désigne pas.
        if (! array_key_exists('agent_id', $data)) {
            $data['agent_id'] = PersonnelDeLAgence::estPersonnel($user, $property->agency_id) ? $user->id : null;
        }

        // TCK-595 (ADR-0049 §2) — une vente sans montant naît avec prix × taux. Jamais une location :
        // son `commission_rate` est le taux de gestion des reversements (ADR-0039), un autre flux.
        if (($data['commission_amount'] ?? null) === null
            && self::maySetCommissionTerms($user, $property->agency_id)
            && ($data['type'] ?? null) === LeaseType::Sale->value
            && isset($data['sale_price'], $data['commission_rate'])) {
            $data['commission_amount'] = (float) $data['sale_price'] * (float) $data['commission_rate'] / 100;
        }
        // TCK-1924 (P170.06, décision du porteur) — dérivée ou saisie, la commission s'arrondit à
        // l'unité de la devise du bail : `round(…, 2)` laissait 30 864,18 XOF (ADR-0009).
        $data['commission_amount'] = self::roundCommission($data['commission_amount'] ?? null, $devise);

        return [$data, $garantsRepris];
    }

    /**
     * TCK-3622 (P304.07) — une location a un loyer, une vente un prix, strictement positifs : sans loyer, l'échéancier
     * réclamait 0 F chaque mois. Jugé après toute reprise (candidature, bien) et après les refus d'autorisation.
     *
     * @param  array<string, mixed>  $data
     */
    private static function assertUnPrixPositif(array $data): void
    {
        [$champ, $code] = ($data['type'] ?? null) === LeaseType::Sale->value
            ? ['sale_price', 'errors.lease.sale_price_required']
            : ['monthly_rent', 'errors.lease.rent_required'];

        if ((float) ($data[$champ] ?? 0) <= 0) {
            throw ValidationException::withMessages([$champ => [__($code)]]);
        }
    }

    /**
     * TCK-2894 (ADR-0110 § 10) — les termes d'une CANDIDATURE que le bail reprend quand la requête ne
     * les envoie pas : le loyer (le montant de la candidature, soit le loyer du bien à sa création —
     * ADR-0102 § 3 — et non son loyer actuel), la caution (`security_deposit_amount`, instantané) et
     * la fin (début du bail + `term_months`, veille comprise : la convention de continuité de
     * `LeaseRenewalService`). « Envoyé » se juge par la présence de la clé : `deposit_amount: 0` ou
     * `null` envoyés l'emportent — la requête a dit « pas de caution », la reprise ne la contredit pas.
     * TCK-4089 — une OFFRE d'achat acceptée donne son prix convenu au contrat de vente, et rien d'autre ; en attente, rien. Un séjour
     * ne donne rien : son montant n'est ni un loyer ni un prix. Un montant dans une autre
     * devise que celle du bail non plus (TCK-3238).
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function reprendreLaCandidature(Booking $reservation, array $data): array
    {
        $memeDevise = ($reservation->currency?->value ?? $data['currency']) === $data['currency'];
        $vente = ($data['type'] ?? null) === LeaseType::Sale->value;
        $accordee = $reservation->kind === BookingKind::Offer && in_array($reservation->status, [BookingStatus::Confirmed, BookingStatus::Completed], true);
        if ($accordee && $vente && $memeDevise
            && ! array_key_exists('sale_price', $data) && $reservation->total_amount !== null) {
            $data['sale_price'] = (string) $reservation->total_amount;
        }
        if ($reservation->kind !== BookingKind::Application) {
            return $data;
        }

        if ($memeDevise && ! array_key_exists('monthly_rent', $data) && $reservation->total_amount !== null) {
            $data['monthly_rent'] = (string) $reservation->total_amount;
        }
        if ($memeDevise && ! array_key_exists('deposit_amount', $data) && $reservation->security_deposit_amount !== null) {
            $data['deposit_amount'] = (string) $reservation->security_deposit_amount;
        }
        // ADR-0151 § 2 : une vente n'a pas de fin.
        if (! $vente && ! array_key_exists('end_date', $data) && $reservation->term_months !== null && ! empty($data['start_date'])) {
            $data['end_date'] = Carbon::parse((string) $data['start_date'])
                ->addMonthsNoOverflow((int) $reservation->term_months)
                ->subDay()
                ->toDateString();
        }

        return $data;
    }

    /**
     * TCK-2894 (ADR-0110 § 3, § 10) — les garants de la réservation que le bail rattache, quand la
     * requête n'en nomme aucun (`guarantor_id` envoyé l'emporte). Le même prédicat que le garant
     * nommé (TCK-587 B2, TCK-2285) : lisible par le créateur (`view`) et de l'agence du bien. Un
     * garant que le créateur ne lirait pas n'est pas rattaché — la reprise ne contourne pas la règle.
     *
     * @param  array<string, mixed>  $data
     * @return list<int>
     */
    private static function garantsRepris(Booking $reservation, User $user, Property $property, array $data): array
    {
        if (! empty($data['guarantor_id'])) {
            return [];
        }

        return $reservation->guarantors()
            ->orderBy('booking_guarantor.id')
            ->get()
            ->filter(fn (Guarantor $g): bool => $user->can('view', $g) && ContactDeLAgenceDuBien::garant($g, $property->agency_id))
            ->take(3)
            ->map(fn (Guarantor $g): int => (int) $g->id)
            ->values()
            ->all();
    }

    /**
     * TCK-2734 (décision 7 du porteur, 2026-11-12) — l'ordre global des verrous (`takussan-api/CLAUDE.md`,
     * piège n° 10) pour qui écrit un bail ET les réservations de son bien : le BIEN d'abord, puis la ligne
     * du bail, relue. `PropertyOwnerTransfer` écrit les baux après le bien, et `BookingService::confirm()`
     * les réservations après lui : prendre le bail avant le bien inverserait l'ordre. Dans la transaction
     * de l'appelant.
     *
     * L'AGENCE vient après (réserve r2 de la vérification de d87e423e7) : l'envoi la touche par le journal
     * (clé étrangère `activity_log.agency_id`) et par le compteur de `LeaseObserver`. Ne pas la verrouiller
     * ici en tête : tout écrivain qui tient un bien puis journalise s'interbloquerait avec. C'est l'achat de
     * boost qui a changé d'ordre (`BoostPurchaseService::lock()`, bien puis agence).
     */
    public static function verrouillerLeBienPuisLeBail(Lease $lease): Lease
    {
        Property::query()->whereKey($lease->property_id)->lockForUpdate()->first();

        /** @var Lease */
        return Lease::query()->whereKey($lease->getKey())->lockForUpdate()->firstOrFail();
    }

    /**
     * TCK-2734 (décision 7 du porteur, 2026-11-12, contre la recommandation) — les candidatures du bien
     * se closent quand le bail PART : à l'envoi en signature (`LeaseSignatureService::request()`) ou à
     * la signature sur papier (`signOnPaper()`, qui accepte un brouillon), et plus à la création du
     * brouillon. Un brouillon abandonné ne ferme donc rien.
     *
     * - La réservation d'origine (`booking_id`) et les candidatures ouvertes du LOCATAIRE passent
     *   `completed` (P48.03), sans avis ; pour une vente, les offres ouvertes de l'acheteur aussi (TCK-4089).
     * - Les autres candidatures ouvertes (`pending`, `confirmed`) passent `rejected`, avec l'avis
     *   « Candidature non retenue », un par client, après le commit.
     *
     * Un renouvellement ne ferme rien : le locataire reste, le bien n'est pas reloué.
     * Un second envoi (bail déjà `pending_signature`) ne retrouve que ce qui est ouvert depuis le premier.
     *
     * L'appelant tient la transaction et a pris {@see self::verrouillerLeBienPuisLeBail()}.
     */
    public function cloreLesCandidaturesDuBien(Lease $lease, User $by): void
    {
        if ($lease->renewed_from_lease_id !== null) {
            return;
        }

        $reservation = $lease->booking_id !== null
            ? Booking::query()->whereKey($lease->booking_id)->where('property_id', $lease->property_id)->first()
            : null;
        $candidatures = $this->verrouillerLesCandidaturesOuvertes($lease, $reservation);

        if ($reservation !== null) {
            $this->terminerLaReservation($reservation, $lease, $by);
        }
        $this->fermerLesCandidatures($candidatures, (int) $lease->tenant_id, $lease, $by);
    }

    /**
     * TCK-2734 — les candidatures encore ouvertes du bien (`pending`, `confirmed`) et la réservation
     * d'origine, verrouillées en UNE passe par identifiant croissant, APRÈS le bien. Rend les
     * candidatures hors la réservation d'origine, que {@see self::terminerLaReservation()} traite.
     * Les séjours n'y sont pas (un séjour a ses nuits), ni les offres d'achat des autres : plusieurs offres sur un bien
     * à vendre sont normales. TCK-4089 — un contrat de VENTE y ajoute les offres ouvertes de son acheteur : elles ont abouti.
     *
     * @return Collection<int, Booking>
     */
    private function verrouillerLesCandidaturesOuvertes(Lease $lease, ?Booking $reservation): Collection
    {
        return Booking::query()
            ->where(fn ($q) => $q
                ->where(fn ($q) => $q
                    ->where('property_id', $lease->property_id)
                    ->where(fn ($q) => $q
                        ->where('kind', BookingKind::Application->value)
                        ->when($lease->type === LeaseType::Sale, fn ($q) => $q
                            ->orWhere(fn ($q) => $q->where('kind', BookingKind::Offer->value)->where('customer_id', $lease->tenant_id))))
                    ->whereIn('status', [BookingStatus::Pending->value, BookingStatus::Confirmed->value]))
                ->when($reservation !== null, fn ($q) => $q->orWhere('id', $reservation->getKey())))
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->reject(fn (Booking $b) => $reservation !== null && $b->is($reservation))
            ->values();
    }

    /**
     * TCK-2734 (seconde porte ; décision 7 du 2026-11-12 : à l'envoi du bail) — les autres
     * candidatures ouvertes du bien se ferment, acceptée comprise. Sans cela, une candidature acceptée qu'un bail tiré d'une AUTRE
     * (ou créé sans `booking_id`) laissait `confirmed` retenait le bien, et toute confirmation suivante
     * rendait `409 booking.application_already_accepted`.
     *
     * - Celles du LOCATAIRE du bail sont les siennes, nommées par `booking_id` ou non : `completed`,
     *   comme la réservation d'origine, sans avis — lui dire « non retenue » serait faux.
     * - Les autres passent `rejected` (ce que `reject()` ne fait que d'une demande en attente) ; leur
     *   auteur reçoit « Candidature non retenue » APRÈS le commit, une fois, et `BookingClosed`
     *   (déjà différé au commit) ouvre la tâche de remboursement d'un acompte encaissé.
     *
     * @param  Collection<int, Booking>  $candidatures  verrouillées par {@see self::verrouillerLesCandidaturesOuvertes()}
     */
    private function fermerLesCandidatures(Collection $candidatures, int $tenantId, Lease $lease, User $user): void
    {
        // Vérification adverse de TCK-2734-b — un avis par AUTEUR : un client qui a deux candidatures
        // ouvertes sur le bien lit une fois « non retenue », pas deux. Chaque candidature se ferme.
        $avises = [];
        foreach ($candidatures as $candidature) {
            if ((int) $candidature->customer_id === $tenantId) {
                $this->terminerLaReservation($candidature, $lease, $user);

                continue;
            }

            $candidature->forceFill([
                'status' => BookingStatus::Rejected,
                'cancelled_at' => now(),
            ])->save();
            $candidature->cancelPendingPayments();

            activity('Booking')
                ->performedOn($candidature)
                ->causedBy($user)
                ->withProperties(['lease_id' => $lease->id])
                ->event('booking_not_selected')
                ->log('booking_not_selected');

            $premierAvis = ! isset($avises[(int) $candidature->customer_id]);
            $avises[(int) $candidature->customer_id] = true;

            if ($premierAvis) {
                DB::afterCommit(function () use ($candidature): void {
                    $client = $candidature->customer?->user;
                    if ($client !== null) {
                        app(NotificationService::class)->send(
                            $client,
                            NotificationCode::BookingApplicationNotSelected,
                            BookingNotificationParams::for($candidature, NotificationCode::BookingApplicationNotSelected),
                            BookingNotificationParams::target($candidature),
                        );
                    }
                });
            }
            BookingClosed::dispatch($candidature, BookingClosed::REASON_REJECTED, $user->id);
        }
    }

    /**
     * P48.03 (TCK-2352, décision du porteur du 2026-10-25) — la réservation dont naît le bail passe
     * `completed` : seule `confirmed` bloque des nuits (`PropertyAvailabilityService`), et la
     * candidature retenue gardait les siennes après le bail. Relue sous verrou, comme
     * `CompleteEndedBookingsJob` ; seule une réservation encore ouverte (`pending`, `confirmed`)
     * change : une réservation close (annulée, refusée, expirée, terminée) garde son statut.
     */
    private function terminerLaReservation(Booking $reservation, Lease $lease, User $user): void
    {
        $verrouillee = Booking::query()->whereKey($reservation->getKey())->lockForUpdate()->first();
        if ($verrouillee === null
            || ! in_array($verrouillee->status, [BookingStatus::Pending, BookingStatus::Confirmed], true)) {
            return;
        }

        $verrouillee->forceFill(['status' => BookingStatus::Completed])->save();

        activity('Booking')
            ->performedOn($verrouillee)
            ->causedBy($user)
            ->withProperties(['lease_id' => $lease->id])
            ->event('booking_completed')
            ->log('booking_completed');
    }

    /** TCK-1924 (P170.06) — la commission d'un bail, arrondie à l'unité de sa devise ; nulle reste nulle. */
    public static function roundCommission(mixed $amount, Currency|string|null $currency): ?float
    {
        return $amount === null ? null : Currency::roundAmount((float) $amount, $currency);
    }

    /**
     * Les champs du mandat d'agence (ADR-0049 §1-§2) que seul son personnel écrit.
     *
     * TCK-2286 (P227.01, amendement d'ADR-0049 du 2026-10-25) — `commission_rate` aussi : pour une
     * location, c'est le taux de gestion que le reversement retient (`PayoutCalculator`), et le
     * bailleur le mettait à 0 à la création comme au renouvellement.
     */
    public const COMMISSION_TERMS = ['commission_amount', 'agent_id', 'commission_rate'];

    /**
     * TCK-2679 — les types d'échéance que l'échéancier émet PAR PÉRIODE : le loyer, et les charges du
     * contrat à côté de lui. La sortie et le renouvellement les traitent de même. La pénalité de
     * retard et la révision du loyer restent sur le seul loyer.
     *
     * Le contrôle « échéancier déjà émis » reste sur le seul loyer : une échéance de charges SAISIE à
     * la main (régularisation, toujours permise) ferait sinon taire l'échéancier, comme la caution
     * avant TCK-957 (mesuré : `DepositInstalmentScheduleTest`). Le doublon de charges est fermé
     * période par période ({@see self::chargesAlreadyCalled()}).
     *
     * @var list<string>
     */
    public const SCHEDULED_PERIOD_TYPES = [LeasePaymentType::Rent->value, LeasePaymentType::Charges->value];

    /**
     * TCK-595 (verif-595 B1) — les termes de commission ne s'écrivent que par le personnel
     * de l'agence du bail qui tient `leases.create` (la capacité qui ouvre le bail). Le bailleur et
     * le locataire ne les écrivent jamais. À la création, une valeur nulle vaut absence ; à la
     * modification (`$nullIsWrite`), effacer le négociateur est une écriture.
     *
     * @param  array<string, mixed>  $data
     */
    public function assertMaySetCommissionTerms(User $user, ?int $agencyId, array $data, bool $nullIsWrite = false): void
    {
        $written = array_filter(
            array_intersect_key($data, array_flip(self::COMMISSION_TERMS)),
            static fn ($value) => $nullIsWrite || $value !== null,
        );
        abort_code_if($written !== [] && ! self::maySetCommissionTerms($user, $agencyId), 403, 'lease.commission_forbidden');
    }

    /**
     * P351.07 (ADR-0049, amendement du 2026-12-26) — la seule exception à `lease.commission_locked` : le bailleur a activé le bail
     * lui-même, sans agent ni montant. Un renouvellement n'a pas de ligne au grand livre, donc rien à compléter.
     */
    public static function commissionACompleter(Lease $lease): bool
    {
        return $lease->activated_by_landlord
            && $lease->agency_id !== null
            && $lease->signed_at !== null
            && ! in_array($lease->status, [LeaseStatus::Draft, LeaseStatus::PendingSignature], true)
            && $lease->renewed_from_lease_id === null
            && $lease->agent_id === null
            && $lease->commission_amount === null;
    }

    /** Qui la complète : l'administrateur de l'agence du bail, jamais l'agent ni le bailleur. */
    public static function peutCompleterLaCommission(User $user, Lease $lease): bool
    {
        return self::commissionACompleter($lease)
            && self::maySetCommissionTerms($user, (int) $lease->agency_id)
            && $user->isAgencyAdminAt((int) $lease->agency_id);
    }

    public static function maySetCommissionTerms(User $user, ?int $agencyId): bool
    {
        if ($agencyId === null || $user->staffAgencyId() !== $agencyId) {
            return false;
        }

        $agency = Agency::query()->find($agencyId);

        return $agency !== null && $user->canActAt(Capability::LeasesCreate, $agency);
    }

    public function activate(Lease $lease): Lease
    {
        abort_code_unless(
            $lease->status === LeaseStatus::Draft,
            422,
            'lease.not_draft_activate'
        );
        $lease->unsetRelation('property'); // TCK-3783 — relu sous le verrou du bien.

        return $this->completeActivation($lease);
    }

    /**
     * TCK-3636 (P308.02, ADR-0042, amendement du 2026-12-25) — tout ce qui refuse l'entrée en vigueur d'un bail (409) :
     * bail d'origine qui ne se renouvelle plus, échéance déjà réglée, bien déjà loué ou vendu. Lu par l'activation et,
     * avant elle, par la dernière signature : un code juste ne se perd pas sur un refus prévisible.
     *
     * @return Lease|null le bail d'origine que l'activation relèvera
     */
    public function jugerLActivation(Lease $lease): ?Lease
    {
        $parent = app(LeaseRenewalService::class)->parentARelever($lease);
        BauxEnCours::refuserUnSecond($lease);

        return $parent;
    }

    /**
     * TCK-596 §4B (ADR-0042 §6, §8) — ce que fait toute activation, quelle qu'en soit la voie
     * (service interne, seconde signature par code, signature papier) : `active`, `signed_at`,
     * échéancier, `LeaseActivated`. L'appelant a jugé l'état de départ ; sous transaction, il tient
     * le verrou du bien, puis celui de la ligne du bail ({@see self::verrouillerLeBienPuisLeBail()}).
     */
    public function completeActivation(Lease $lease): Lease
    {
        // VERIF-596 passe 5 (M-E) — un renouvellement né `pending_signature` relève son parent ICI
        // et non à sa création : coupure de la fin, annulation des échéances du chevauchement,
        // `renewed`. Une échéance réglée entre-temps refuse l'activation (409), transaction annulée.
        $fresh = DB::transaction(function () use ($lease) {
            // ADR-0148 (TCK-3479) — un seul bail en cours par bien : jugé sous le verrou du bien, déjà tenu par les
            // voies de signature, pris ici pour `activate()`.
            Property::query()->whereKey($lease->property_id)->lockForUpdate()->first();
            // TCK-3783 (P327.09) — un brouillon seulement : un contrat déjà en signature va à son terme.
            abort_code_if(GestesDuBail::refusDeConclure($lease) !== null, 422, GestesDuBail::BIEN_FERME);
            $parent = $this->jugerLActivation($lease);
            if ($parent !== null) {
                app(LeaseRenewalService::class)->completeHandOver($parent, $lease);
            }

            $lease->update([
                'status' => LeaseStatus::Active,
                'signed_at' => now(),
            ]);

            return $lease->refresh();
        });

        // `afterCommit` : une activation dans la transaction d'une signature n'émet l'échéancier
        // qu'une fois la ligne validée (sans transaction, l'émission est immédiate).
        GenerateLeasePaymentSchedule::dispatch($fresh)->afterCommit();

        // TCK-265 — fan out the welcome notification to the tenant.
        // The event is `ShouldDispatchAfterCommit`, so even if the caller
        // wraps activation in a transaction the listener still sees the
        // committed `status = active` row.
        LeaseActivated::dispatch($fresh);

        // TCK-3606 (P300.03) — des séjours déjà confirmés sur ses dates : l'agence est prévenue, rien n'est annulé.
        DB::afterCommit(fn () => app(SejoursSousBail::class)->prevenir($fresh));

        return $fresh;
    }

    /**
     * L'émission à la main, après l'activation. TCK-3535 (P297.06) — le locataire en est avisé : l'écran de
     * ses paiements le lui promet, et son premier message serait sinon une relance.
     */
    public function generateSchedule(Lease $lease): int
    {
        $ecrites = $this->scheduleUnderLock($lease, failIfExists: true);
        app(AvisDEcheancierTardif::class)->envoyer($lease, $ecrites);

        return $ecrites;
    }

    /**
     * La même génération, muette quand l'échéancier existe déjà : pour la tâche de file
     * (`GenerateLeasePaymentSchedule`), qu'une génération manuelle concurrente a pu devancer.
     */
    public function generateScheduleIfMissing(Lease $lease): int
    {
        return $this->scheduleUnderLock($lease, failIfExists: false);
    }

    /**
     * VERIF-596 (hors diff, fermé ici) — le contrôle « aucune échéance » se fait sous le verrou de
     * la ligne `leases`, sur le bail relu. Il se faisait avant la transaction : un clic sur
     * `generate-schedule` concurrent de la tâche de renouvellement (ou de l'activation) lisait
     * tous deux zéro échéance, et l'échéancier était créé deux fois.
     *
     * The whole schedule is one transaction: a mid-loop failure must not leave a partial schedule,
     * which the `$existing > 0` guard would then make permanently unrecoverable on retry.
     */
    private function scheduleUnderLock(Lease $lease, bool $failIfExists): int
    {
        return DB::transaction(function () use ($lease, $failIfExists): int {
            /** @var Lease $lease */
            $lease = Lease::query()->whereKey($lease->getKey())->lockForUpdate()->firstOrFail();
            // P46.04 (TCK-957) — l'échéancier existe si le bail a des échéances de loyer dues, celles
            // que cette méthode émet. Compter toutes les lignes faisait d'une caution saisie avant
            // l'activation un échéancier : la tâche se taisait, et le bail n'avait aucun loyer.
            // TCK-3011 — la règle d'`abilities.generate_schedule`, relue ici sous verrou.
            $existing = GestesDuBail::echeancierEmis($lease);
            // L'ordre des contrôles de chaque appelant est conservé : la tâche se tait d'abord sur un
            // échéancier existant, la route refuse d'abord un bail inactif.
            if ($existing && ! $failIfExists) {
                return 0;
            }
            // TCK-3770 (P326.01, ADR-0151 § 1) — une vente en vigueur n'émet que l'échéance de son acompte, jamais un loyer.
            if ($lease->type === LeaseType::Sale && $lease->status === LeaseStatus::Active) {
                abort_code_if($failIfExists && ! GestesDuBail::echeancierGenerable($lease), 422, 'lease.schedule_exists');

                return $this->writeDepositInstalment($lease, Carbon::parse($lease->start_date));
            }
            abort_code_unless(GestesDuBail::echeancierGenerable($lease), 422, 'lease.not_active_schedule');
            abort_code_if($existing, 422, 'lease.schedule_exists');

            $start = Carbon::parse($lease->start_date);
            $end = $lease->end_date ? Carbon::parse($lease->end_date) : null;
            $frequency = $lease->payment_frequency ?? PaymentFrequency::Monthly;
            $amount = (float) ($lease->monthly_rent ?? 0);
            $paymentDay = LeaseDefaults::jourDePaiement($lease);

            $current = $start->copy()->day(min($paymentDay, $start->daysInMonth));

            // TCK-4102 — le jour de paiement du mois d'entrée est passé : la première échéance est celle du mois SUIVANT,
            // quelle que soit la fréquence. Avancer d'une période entière ne facturait jamais les mois sautés : deux
            // pour un bail au trimestre, onze pour un bail à l'année.
            // ADR-0176 (TCK-4103) — un bail qui porte `entry_month_billing` dit lui-même ce que vaut son mois d'entrée ; sans lui
            // (bail antérieur, renouvellement), la règle d'avant.
            $choix = $lease->entry_month_billing;
            $auxJoursHabites = $choix === EntryMonthBilling::Prorated && $start->day > 1;
            $moisEntier = $choix === EntryMonthBilling::Full || ($choix === EntryMonthBilling::Prorated && ! $auxJoursHabites);
            $premierJourDePaiement = $current->copy()->max($start);
            if ($choix === null ? $current->lt($start) : ! $moisEntier) {
                $current = $current->addMonthNoOverflow();
            }

            $regleJusquA = RepriseDuBail::dernierMoisRegle($lease);
            $deposits = $this->writeDepositInstalment($lease, $start);
            $count = 0;
            $chargeCount = 0;

            if ($auxJoursHabites && ($regleJusquA === null || $start->copy()->startOfMonth()->gt($regleJusquA))) {
                $loyerDEntree = RepriseDuBail::loyerDAlors($lease, $start) ?? $amount;
                $chargeCount += 1 + EcheanceDuMois::ecrireLeMoisDEntree($lease, $premierJourDePaiement, $loyerDEntree);
            }

            while ($end === null || $current->lte($end)) {
                // P04.01 (TCK-667) — une échéance couvre tous les mois de sa période et les facture
                // chacun : loyer mensuel × mois. La dernière s'arrête au mois de fin du bail.
                $periodStart = $current->copy()->startOfMonth();
                $months = EcheanceDuMois::moisParPeriode($lease);
                if ($end !== null) {
                    $months = min($months, (int) $periodStart->diffInMonths($end->copy()->startOfMonth()) + 1);
                }

                // ADR-0152 (TCK-3756) — un mois déclaré réglé avant Takussan n'a pas d'échéance ; une période entamée ne doit
                // que ses mois restants, au jour de paiement du premier d'entre eux.
                // ADR-0176 — jamais dû avant l'entrée : un mois entier dont le jour de paiement est passé se paie ce jour-là.
                $dueLe = $current->copy()->max($start);
                if ($regleJusquA !== null && $periodStart->lte($regleJusquA)) {
                    $reste = $months - ((int) $periodStart->diffInMonths($regleJusquA) + 1);
                    if ($reste <= 0) {
                        $current = $this->advancePeriod($current, $frequency);

                        continue;
                    }
                    $periodStart = Carbon::parse($regleJusquA)->addMonth();
                    $months = $reste;
                    $dueLe = $periodStart->copy()->day(min($paymentDay, $periodStart->daysInMonth));
                }

                $chargeCount += EcheanceDuMois::ecrire($lease, $dueLe, $periodStart, $months, RepriseDuBail::loyerDAlors($lease, $periodStart) ?? $amount);
                $count++;
                $current = $this->advancePeriod($current, $frequency);

                // Sans date de fin, douze loyers : la tâche nocturne garde la suite (`ProlongationDeLEcheancier`, TCK-3627).
                if ($end === null && $count >= 12) {
                    break;
                }
            }

            return $count + $chargeCount + $deposits;
        });
    }

    /**
     * TCK-2375 (P04.10, ADR-0039, amendement du 2026-10-25 sur la caution) — l'échéancier écrit
     * l'échéance de caution : `deposit_amount`, due au début du bail. Sans elle, aucun chemin
     * n'écrivait de caution (la saisie la refuse depuis TCK-1920), et la restitution, bornée à la
     * caution encaissée, ne rendait rien. Aucune pour un bail sans caution ; aucune pour un renouvellement, dont la caution
     * reste celle du bail d'origine (`Lease::collectedDeposit` lit la chaîne) ; aucune seconde quand
     * le bail en porte déjà une (régénération, ligne antérieure à TCK-1920). Aucune non plus pour une caution déclarée versée
     * avant Takussan (ADR-0152). Rend 1 si elle est écrite.
     */
    private function writeDepositInstalment(Lease $lease, Carbon $start): int
    {
        if (! GestesDuBail::cautionAEmettre($lease)) {
            return 0;
        }

        LeasePayment::create([
            'lease_id' => $lease->id,
            'reference_number' => ReferenceNumberGenerator::leasePayment(),
            'payer_id' => $lease->tenant_id,
            'payment_type' => LeasePaymentType::Deposit->value,
            'amount' => (float) $lease->deposit_amount,
            'currency' => $lease->currency?->value ?? 'XOF',
            'status' => PaymentStatus::Pending,
            'due_date' => $start->toDateString(),
            'period_start' => $start->toDateString(),
            'period_end' => $start->toDateString(),
        ]);

        return 1;
    }

    private function advancePeriod(Carbon $date, PaymentFrequency $frequency): Carbon
    {
        return match ($frequency) {
            PaymentFrequency::Monthly => $date->addMonth(),
            PaymentFrequency::Quarterly => $date->addMonths(3),
            PaymentFrequency::Yearly => $date->addYear(),
        };
    }

    /**
     * TCK-2764 (décision du porteur du 2026-11-12) — abandonner un brouillon jamais envoyé en signature :
     * suppression DOUCE. La ligne reste (`deleted_at`), avec sa candidature d'origine, ses garants et
     * ses documents ; elle cesse d'occuper le bien, parce que `BookingService::bauxQuiOccupent()` part
     * de `Lease::query()`, qui écarte les lignes supprimées. Aucune candidature ne bouge — la fermer est
     * un second geste, celui de l'écran (`reject` ou `cancel` de la réservation).
     *
     * Le bien puis le bail (`verrouillerLeBienPuisLeBail()`), comme l'envoi en signature : de deux
     * ordres concurrents, le second relit la ligne. Un envoi passé d'abord laisse `pending_signature`
     * (422 ci-dessous) ; un abandon passé d'abord laisse une ligne supprimée, que l'envoi ne trouve plus
     * (404).
     *
     * Une échéance non annulée, de tout type, refuse l'abandon : de l'argent saisi ne disparaît pas
     * avec un brouillon. Un état des lieux ENGAGÉ aussi (`lease.abandon_has_inventory`) ; des brouillons
     * d'état des lieux jamais signés, eux, sont supprimés en douceur avec le bail (TCK-2764 4a).
     */
    public function abandonDraft(Lease $lease, User $by, ?string $reason = null): Lease
    {
        $abandonne = DB::transaction(function () use ($lease, $by, $reason): Lease {
            $locked = self::verrouillerLeBienPuisLeBail($lease);

            // TCK-3011 (D4) — les règles d'`abilities.abandon` (`GestesDuBail`), relues sur la ligne verrouillée.
            abort_code_unless(GestesDuBail::brouillon($locked), 422, 'lease.not_draft_abandon');
            abort_code_if(GestesDuBail::echeanceSaisie($locked), 422, 'lease.abandon_has_payments');
            // TCK-2764 4a (décision du porteur du 2026-11-13, qui assouplit r1) — un état des lieux ENGAGÉ
            // (`Inventory::engage()` : sorti du brouillon, ou portant une signature) refuse l'abandon ; des
            // brouillons jamais signés partent avec le bail, en suppression douce, plutôt que de rester
            // sans bail (`lease: null`) dans la liste. Ils se relisent ici, sous verrou, après le bien et le
            // bail (piège n° 10) : tout écrivain d'un état des lieux (`InventoryService::underLock`,
            // `InventorySignatureService::sign`) prend sa ligne d'abord, donc un envoi en signature ou une
            // signature concurrents passent avant (422 ici) ou après (404 chez eux, la ligne est supprimée).
            // `InventoryService::create()` prend le même bien puis le même bail : de deux ordres
            // concurrents, le second voit l'autre.
            $etatsDesLieux = $locked->inventories()->orderBy('id')->lockForUpdate()->get();
            abort_code_if(GestesDuBail::etatDesLieuxEngage($etatsDesLieux), 422, 'lease.abandon_has_inventory');

            foreach ($etatsDesLieux as $etat) {
                $etat->delete();
            }
            $locked->delete();

            activity('Lease')
                ->performedOn($locked)
                ->causedBy($by)
                ->withProperties([
                    'lease_id' => $locked->id,
                    'property_id' => $locked->property_id,
                    'booking_id' => $locked->booking_id,
                    'reason' => $reason,
                    // TCK-2764 4a — les brouillons d'état des lieux partis avec le bail.
                    'inventory_ids' => $etatsDesLieux->pluck('id')->all(),
                ])
                ->event('lease_draft_abandoned')
                ->log('lease_draft_abandoned');

            return $locked;
        });

        // P355.08 — le bailleur qui avait ouvert ce brouillon (le journal le dit) apprend qu'un autre l'a abandonné.
        $ouvreur = Activity::query()->forSubject($abandonne)->where('event', 'created')->orderBy('id')->value('causer_id');
        if ($ouvreur !== null && (int) $ouvreur === (int) $abandonne->landlord_id) {
            rescue(fn () => app(AvisAuxPartiesDuBail::class)->auBailleur($abandonne, NotificationCode::LeaseDraftAbandoned, [], $by));
        }

        return $abandonne;
    }
}
