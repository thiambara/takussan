<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Resources\Api\Admin\AgencyDetailResource;
use App\Http\Resources\PropertyResource;
use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BoostStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformAbility;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\LeasePayment;
use App\Models\PlatformPayout;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Models\User;
use App\Services\Admin\NominationDAdministrateur;
use App\Services\Agency\AgencyAttention;
use App\Services\Agency\TempsDeSuspension;
use App\Services\Audit\ActivityLabels;
use App\Services\Billing\QuotaResolver;
use App\Services\Credits\CreditLedger;
use App\Services\Dashboard\AgencyRevenue;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Kyc\AgencyKycState;
use App\Services\Payout\PayoutCalculator;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\Http\ParametreUnique;
use App\Support\Masking;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;

class AgencyDetailController extends Controller
{
    public function show(Request $request, Agency $agency): JsonResponse
    {
        // TCK-600 (ADR-0047) — l'administrateur principal est une personne : un `viewer` lit
        // l'agence, pas ses membres.
        $agency->load(self::readsPeople($request) ? ['primaryAdmin', 'addresses', 'kycDossier'] : ['addresses', 'kycDossier']);

        // TCK-3080 — `primary_admin.phone` est une lecture neuve d'une donnée personnelle : elle se journalise.
        // ⚠ `relationLoaded` d'abord : lire `primaryAdmin` le chargerait, et la ressource le servirait au `viewer`.
        if (self::readsPeople($request) && $agency->relationLoaded('primaryAdmin') && $agency->primaryAdmin !== null) {
            app(PersonalDataAccessLogger::class)->record(
                $request->user(), $agency->primaryAdmin, PersonalDataAccessLogger::SURFACE_USER_DETAIL, (int) $agency->id,
            );
        }

        return $this->json([
            'data' => (new AgencyDetailResource($agency))->resolve($request) + [
                'suspension' => $this->suspension($agency),
            ] + $this->attention($request, $agency),
        ]);
    }

    /**
     * TCK-3080 (audit 09, chantier B) — ce que la fiche dit d'un coup d'œil : `kyc` (même forme que la liste, complète
     * au seul `platform.kyc.view`), `plan` (plus la commission effective et la fin de période), `pending_decisions`
     * FILTRÉES par geste (jamais un élément refusé), `legal` (NINEA masqué ; en clair au seul `super_admin`, clé
     * absente sinon).
     *
     * @return array<string, mixed>
     */
    private function attention(Request $request, Agency $agency): array
    {
        $user = $request->user();
        $litKyc = $user instanceof User && $user->hasPlatformAbility(PlatformAbility::KycView);
        $superAdmin = $user instanceof User && $user->agitEnConsole();
        $dossier = $agency->kycDossier;

        $abonnement = AgencyAttention::currentSubscriptions([(int) $agency->id])->get($agency->id);
        $plan = AgencyAttention::plan($abonnement);
        if ($plan !== null) {
            $plan += [
                'fee_pct_effective' => number_format(app(QuotaResolver::class)->effectivePlatformFeePct($abonnement), 2, '.', ''),
                'current_period_end' => $this->instant($abonnement->current_period_end),
            ];
        }

        $decisions = [];
        if ($litKyc && $dossier !== null) {
            $etat = AgencyKycState::state($dossier->status, $dossier->expires_at);
            $cible = ['type' => 'kyc_dossier', 'id' => (int) $dossier->id];
            if ($etat === 'submitted') {
                $decisions[] = ['kind' => 'kyc_submitted', 'since' => $this->instant($dossier->submitted_at), 'target' => $cible];
            } elseif ($etat === 'expiring') {
                $decisions[] = ['kind' => 'kyc_expiring', 'due_at' => $this->instant($dossier->expires_at), 'target' => $cible];
            }
        }
        if ($superAdmin && ($passage = AgencyAttention::pendingUpgrades([(int) $agency->id])->get($agency->id)) !== null) {
            $decisions[] = [
                'kind' => 'upgrade_pending',
                'since' => $this->instant($passage->submitted_at),
                'target' => ['type' => 'agency_upgrade_request', 'id' => (int) $passage->id],
            ];
        }

        $ninea = is_string($agency->ninea) && $agency->ninea !== '' ? $agency->ninea : null;
        $legal = [
            'legal_name' => $agency->legal_name,
            'ninea_masked' => $ninea === null ? null : Masking::tail($ninea),
            'rccm' => $agency->rccm,
        ];
        if ($superAdmin) {
            $legal['ninea'] = $ninea;
        }

        return [
            'kyc' => $litKyc
                ? AgencyKycState::full($dossier?->id, $dossier?->status, $dossier?->submitted_at, $dossier?->expires_at)
                : AgencyKycState::reduced((bool) $agency->is_verified, $dossier?->expires_at),
            'plan' => $plan,
            'pending_decisions' => $decisions,
            'legal' => $legal,
            // TCK-3738 — aucun administrateur ne peut ouvrir de session : la console peut en nommer un.
        ] + ($superAdmin ? ['without_administrator' => NominationDAdministrateur::attendue($agency)] : []);
    }

    /**
     * TCK-600 (ADR-0048) — une agence suspendue l'affiche avec son motif et sa date : ceux de la
     * suspension en cours. `null` hors suspension.
     *
     * @return array{reason: string|null, suspended_at: string|null}|null
     */
    private function suspension(Agency $agency): ?array
    {
        if ($agency->status !== AgencyStatus::Suspended) {
            return null;
        }

        $enCours = app(TempsDeSuspension::class)->enCours($agency);

        return [
            'reason' => $enCours?->reason,
            'suspended_at' => $this->instant($enCours?->started_at),
        ];
    }

    /**
     * P198.02 (TCK-2032) — le revenu et les transactions des 30 derniers jours sont l'*Encaissé*
     * d'ADR-0057 § 2, lu par {@see CollectedPayments} : ni dépôt de garantie ni restitution, les
     * réservations nettes de remboursement. Ils étaient un `DB::selectOne` brut qui sommait toute
     * ligne payée, restitution comprise et en positif. Les lectures passent par Eloquent, et
     * écartent donc les lignes supprimées en douceur ; les jointures le posent elles-mêmes.
     */
    public function health(Agency $agency): JsonResponse
    {
        $since = now()->subDays(30);
        $agencyId = (int) $agency->id;

        $properties = Property::query()->where('agency_id', $agencyId);

        // Le dernier paiement reste « tout paiement reçu », quel qu'en soit le type.
        $lastPaidAt = collect([
            $this->leasePaymentsOf($agencyId)->where('lease_payments.status', PaymentStatus::Paid->value)
                ->max('lease_payments.paid_at'),
            $this->bookingPaymentsOf($agencyId)->where('booking_payments.status', PaymentStatus::Paid->value)
                ->max('booking_payments.paid_at'),
        ])->filter()->map(fn ($instant) => Carbon::parse($instant))->max();

        $openComplaints = DB::table('property_reports as pr')
            ->join('properties as p', 'p.id', '=', 'pr.property_id')
            ->where('p.agency_id', $agencyId)
            // P223.01 (TCK-2171) — la règle de la file de modération, seule voie pour clore un
            // signalement : celui d'un bien supprimé n'y est pas, il ne compte pas ici non plus.
            ->whereNull('p.deleted_at')
            ->whereNull('pr.resolved_at')
            ->count();

        return $this->json([
            'data' => [
                'active_properties' => (clone $properties)
                    ->whereIn('status', [PropertyStatus::Available->value, PropertyStatus::Published->value])
                    ->count(),
                'properties_in_moderation' => (clone $properties)
                    ->where('status', PropertyStatus::PendingReview->value)
                    ->count(),
                'transactions_30d' => $this->transactionsDepuis($agencyId, $since),
                // TCK-3080 — la MÊME fonction que la colonne `revenue_30d` de la liste des agences ({@see AgencyRevenue}) :
                // loyers, réservations et pénalités réglées (P206.02), une seule définition.
                // P268.06 — dans la devise de l'agence ; une autre devise suit dans `other_currencies`.
                'currency' => PayoutCalculator::agencyCurrency($agency)->value,
                'revenue_30d' => round((float) AgencyRevenue::last30DaysOf($agencyId), 2),
                ...(AgencyRevenue::otherCurrencies([$agencyId], $since, 'revenue_30d')[$agencyId] ?? []),
                // TCK-1116 (P94.01) — `MAX(paid_at)` sort de PostgreSQL sans fuseau (`2026-10-18 21:54:01`),
                // que le front lirait dans le fuseau du navigateur : un instant ADR-0018.
                'last_platform_payment_at' => $lastPaidAt?->utc()->format(DATE_ATOM),
                'open_complaints' => $openComplaints,
            ],
        ]);
    }

    /**
     * Le nombre d'encaissements (loyers de type revenu et réservations hors caution) depuis `$since` : la tuile
     * « Transactions 30 j » et, TCK-3080, `money.payments_30d.count`.
     */
    private function transactionsDepuis(int $agencyId, DateTimeInterface $since): int
    {
        $loyers = CollectedPayments::recuesParLAgence(CollectedPayments::leaseIncome($this->leasePaymentsOf($agencyId)))
            ->where('lease_payments.paid_at', '>=', $since)
            ->count();
        $reservations = CollectedPayments::recuesParLAgence(CollectedPayments::bookingIncome($this->bookingPaymentsOf($agencyId)))
            ->where('booking_payments.paid_at', '>=', $since)
            ->count();

        return $loyers + $reservations;
    }

    /**
     * TCK-3080 (audit 09, chantier B) — l'argent d'une agence, d'un coup d'œil (`super_admin`, refus par défaut de la
     * console). Chaque valeur est lue de sa source existante : l'encaissé des 30 jours ({@see AgencyRevenue}, la
     * fonction de la tuile), les reversements plateforme (`PlatformPayout` : en attente = non payés ni annulés ni en
     * échec, montant net ; dernier versement = `processed_at` du dernier payé), le solde de crédits
     * ({@see CreditLedger::balance()}) et les mises en avant actives (`PropertyBoost`).
     */
    public function money(Agency $agency): JsonResponse
    {
        $agencyId = (int) $agency->id;
        $since = now()->subDays(30);

        $enAttente = PlatformPayout::query()
            ->where('agency_id', $agencyId)
            ->whereIn('status', [PlatformPayoutStatus::Pending->value, PlatformPayoutStatus::Approved->value, PlatformPayoutStatus::Processing->value])
            ->toBase()
            ->selectRaw('currency, SUM(net_amount) AS total')
            ->groupBy('currency')
            ->pluck('total', 'currency');
        $currency = PayoutCalculator::agencyCurrency($agency)->value;
        $dernierVersement = PlatformPayout::query()->where('agency_id', $agencyId)->paid()->max('processed_at');

        return $this->json([
            'data' => [
                // P268.06 — chaque montant dans la devise de l'agence ; une autre devise suit dans `other_currencies`.
                'currency' => $currency,
                'payments_30d' => [
                    'count' => $this->transactionsDepuis($agencyId, $since),
                    'amount' => AgencyRevenue::last30DaysOf($agencyId),
                    ...(AgencyRevenue::otherCurrencies([$agencyId], $since, 'amount')[$agencyId] ?? []),
                ],
                'payouts' => [
                    'pending_amount' => AgencyRevenue::decimal($enAttente[$currency] ?? 0),
                    ...AgencyRevenue::others($enAttente->all(), $currency, 'pending_amount'),
                    'last_paid_at' => $this->instant($dernierVersement ? Carbon::parse($dernierVersement) : null),
                ],
                'credits_balance' => app(CreditLedger::class)->balance($agency),
                'active_boosts' => PropertyBoost::query()->where('agency_id', $agencyId)->where('status', BoostStatus::Active->value)->count(),
            ],
        ]);
    }

    /**
     * TCK-3080 (audit 09, chantier B) — la frise de l'agence, du journal d'activité (`activity_log.agency_id`),
     * chronologique et paginée. LISTE BLANCHE d'événements, et de `detail` par événement : un motif de suspension se
     * lit, aucune donnée personnelle d'un membre n'y figure. Non-fuite (ADR-0047 § 1) : `causer` est ABSENT hors
     * `super_admin` ; sans `platform.kyc.view`, seuls « KYC vérifié » et « KYC expiré » restent du KYC ; les
     * passages en agence (page réservée au `super_admin`) ne se lisent qu'à son niveau.
     */
    public function history(Request $request, Agency $agency): JsonResponse
    {
        $user = $request->user();
        $superAdmin = $user instanceof User && $user->agitEnConsole();
        $litKyc = $user instanceof User && $user->hasPlatformAbility(PlatformAbility::KycView);

        $evenements = array_keys(array_filter(
            self::HISTORY_EVENTS,
            fn (string $porte): bool => match ($porte) {
                'all' => true,
                'kyc' => $litKyc,
                'super_admin' => $superAdmin,
            },
        ));

        $page = Activity::query()
            ->where('agency_id', $agency->id)
            ->whereIn('event', $evenements)
            ->orderBy('created_at')
            ->orderBy('id')
            ->paginate($this->tailleDePage($request, 20));

        $noms = $superAdmin ? collect(app(ActivityLabels::class)->resolve($page->getCollection()))->keyBy('id') : collect();

        $lignes = $page->getCollection()->map(function (Activity $log) use ($superAdmin, $noms): array {
            $ligne = [
                'event' => $log->event,
                'at' => $this->instant($log->created_at),
            ];
            if ($superAdmin) {
                $ligne['causer'] = $noms->get($log->id)['causer'] ?? null;
            }
            $proprietes = $log->properties?->all() ?? [];
            $ligne['detail'] = array_intersect_key($proprietes, array_flip(self::HISTORY_DETAIL[$log->event] ?? []));

            return $ligne;
        })->values()->all();

        return $this->paginated($page, $lignes);
    }

    /**
     * Les événements de la frise et le geste qui les ouvre : `all` (tout niveau qui lit l'agence), `kyc`
     * (`platform.kyc.view`), `super_admin`.
     *
     * @var array<string, 'all'|'kyc'|'super_admin'>
     */
    private const HISTORY_EVENTS = [
        // Inscription.
        'agency_self_opened' => 'all',
        'super_admin_agency_provisioned' => 'all',
        // KYC.
        'kyc_submitted' => 'kyc',
        'kyc_verified' => 'all',
        'kyc_rejected' => 'kyc',
        'kyc_reopened' => 'kyc',
        'kyc_expired' => 'all',
        'super_admin_kyc_reminded' => 'kyc',
        // Passages en agence.
        'agency_upgrade_requested' => 'super_admin',
        'agency_upgrade_approved' => 'super_admin',
        'agency_upgrade_rejected' => 'super_admin',
        'agency_upgrade_revoked' => 'super_admin',
        'super_admin_upgrade_kyc_reminded' => 'super_admin',
        // Suspensions et levées ; vérifications passées (TCK-3080 : leurs routes sont retirées, l'histoire reste).
        'super_admin_agency_suspended' => 'all',
        'super_admin_agency_reinstated' => 'all',
        // TCK-3738 — rouverte, et l'administrateur que la console lui a donné.
        'super_admin_agency_reopened' => 'all',
        'super_admin_agency_admin_named' => 'super_admin',
        'super_admin_agency_verified' => 'all',
        'super_admin_agency_unverified' => 'all',
        // Plans et clôtures.
        'super_admin_subscription_assigned' => 'all',
        'agency_upgrade_subscription_assigned' => 'all',
        'super_admin_subscription_cancelled' => 'all',
    ];

    /** Les clés de `properties` qu'un événement laisse lire, et elles seules. @var array<string, list<string>> */
    private const HISTORY_DETAIL = [
        'super_admin_agency_suspended' => ['reason'],
        'super_admin_agency_reinstated' => ['reason'],
        'super_admin_agency_reopened' => ['reason'],
        'super_admin_agency_admin_named' => ['reason'],
        'super_admin_subscription_cancelled' => ['reason'],
        'super_admin_subscription_assigned' => ['plan_id'],
        'kyc_expired' => ['expires_at'],
    ];

    /** Les échéances des baux non supprimés de l'agence (les échéances supprimées sont écartées par Eloquent). */
    private function leasePaymentsOf(int $agencyId): Builder
    {
        return LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->where('leases.agency_id', $agencyId)
            ->whereNull('leases.deleted_at');
    }

    /** Les paiements des réservations non supprimées des biens non supprimés de l'agence. */
    private function bookingPaymentsOf(int $agencyId): Builder
    {
        return BookingPayment::query()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->join('properties', 'properties.id', '=', 'bookings.property_id')
            ->where('properties.agency_id', $agencyId)
            ->whereNull('bookings.deleted_at')
            ->whereNull('properties.deleted_at');
    }

    public function team(Request $request, Agency $agency): JsonResponse
    {
        // TCK-1137 (P87.04) — les deux branches groupées, comme `AgencyController::listMembers` :
        // sans groupe, un `filter[status]` ne s'appliquait qu'aux propriétaires. Le tri par défaut
        // passe par `defaultSorts()`, pour qu'un `sort=` demandé l'emporte, et en ICU (TCK-1136).
        // P120.02 (TCK-1244) — les administrateurs aussi, par la portée commune `membreDe`.
        $base = User::query()->membreDe((int) $agency->id);

        // TCK-1780 (P176.01) — les trois profils d'agence préchargés DANS l'agence lue : `roles`
        // vaut `profileTypes()`, qui empilait sinon ceux de toutes les agences du compte (l'agent
        // de A qui administre B sortait `agency_admin` dans l'équipe de A). Les autres types
        // (plateforme, prestataire, rôles dérivés) restent ceux du compte, comme TCK-1717.
        $dansLAgence = fn ($profils) => $profils->where('agency_id', $agency->id);

        $users = User::buildQuery($base, $request)
            ->defaultSorts(...[...User::nameSorts(), 'id'])
            // TCK-3084 — `two_factor_enabled` n'est pas un champ de requête (`User::$queryFields`) : sous un
            // `fields[users]=…`, il n'était pas lu et la colonne « Double authentification » valait faux pour tous.
            // Seulement quand une sélection existe : sans `fields`, la ligne entière est lue.
            ->when($request->has('fields'), fn ($q) => $q->addSelect('users.two_factor_enabled'))
            ->with([
                'agencyAdminProfiles' => $dansLAgence,
                'agentProfiles' => $dansLAgence,
                'ownerProfiles' => $dansLAgence,
                'serviceProviderProfile',
                'platformProfile',
                // TCK-4104 — le rôle dérivé `tenant`, sans une requête par membre (comme `AgencyController::members()`).
                'tenantLeases' => fn ($q) => $q->locationsEnCours(),
            ])
            ->paginate(min(max((int) $request->query('per_page', 15), 1), 100));

        return $this->json([
            'data' => $users->getCollection()->map(fn (User $user) => [
                'id' => $user->id,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'full_name' => $user->full_name,
                'email' => $user->email,
                'status' => $user->status?->value,
                'roles' => $user->profileTypes()->all(),
                'last_login_at' => $this->instant($user->last_login_at),
                // TCK-3080 — le second facteur, d'un coup d'œil (la fiche le montre par membre).
                'two_factor_enabled' => (bool) $user->two_factor_enabled,
            ])->values()->all(),
            'meta' => $this->paginationMeta($users),
        ]);
    }

    public function properties(Request $request, Agency $agency): JsonResponse
    {
        // TCK-600 (ADR-0047) — `include=owner` ou `collaborators` servirait des personnes à un
        // `viewer` : ces relations ne se chargent qu'avec la lecture des utilisateurs.
        if (! self::readsPeople($request)) {
            // P216.03 (TCK-2124) — une liste est remplacée par un `include` vide, et n'atteint
            // jamais spatie : elle lui aurait chargé `owner` (TCK-1407, TCK-1866).
            $include = ParametreUnique::chaine($request, 'include');
            $includes = array_filter(
                $include !== null ? explode(',', $include) : [],
                fn (string $include): bool => ! in_array(strtok(trim($include), '.'), ['owner', 'collaborators'], true),
            );
            $request->query->set('include', implode(',', $includes));
        }

        // P119.04 (TCK-1275) — sans `sort=`, du plus récent au plus ancien, départagé par `id` ;
        // la pertinence d'une recherche en tête (`defaultSortsWithRelevance()`, après `buildQuery()`).
        $query = Property::buildQuery(
            Property::query()->where('agency_id', $agency->id),
            $request,
        );
        $query->defaultSorts(...Property::defaultSortsWithRelevance('-created_at', '-id'))
            ->with(['address', 'agency']);

        $properties = $query->paginate(min(max((int) $request->query('per_page', 15), 1), 100));

        return $this->paginated($properties, PropertyResource::collection($properties)->resolve($request));
    }

    private static function readsPeople(Request $request): bool
    {
        $user = $request->user();

        return $user instanceof User && $user->hasPlatformAbility(PlatformAbility::UsersView);
    }
}
