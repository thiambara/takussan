<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Filters\DateBoundaryFilter;
use App\Http\Filters\ExactIdentifierFilter;
use App\Http\Resources\Api\Admin\UserDetailResource;
use App\Http\Resources\Api\Admin\UserListResource;
use App\Http\Resources\Bases\BaseResource;
use App\Models\AccountDeletionRequest;
use App\Models\DataExport;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Lease;
use App\Models\PrivacyRequest;
use App\Models\Profiles\PlatformProfile;
use App\Models\User;
use App\Services\Admin\ImpersonationService;
use App\Services\Admin\PersonWho;
use App\Services\Audit\ActivityLabels;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Sorts\CollatedNameSort;
use App\Support\Audit\PropertyRedactor;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Spatie\Activitylog\Models\Activity;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

class UserDetailController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = User::query();

        if ($search = $this->chaine($request, 'filter.search')) {
            $query->where(function (Builder $q) use ($search): void {
                if (ctype_digit($search)) {
                    $q->orWhere('id', (int) $search);
                }

                // TCK-600 — `like` nu est sensible à la casse sur PostgreSQL : « diop » ne
                // trouvait pas « Diop » (piège n°9 du CLAUDE.md).
                $motif = '%'.addcslashes(CaseInsensitive::fold($search), '\\%_').'%';
                foreach (['first_name', 'last_name', 'email', 'username'] as $colonne) {
                    $q->orWhereRaw(CaseInsensitive::sql($colonne).' like ?', [$motif]);
                }
                $q->orWhere('phone', 'like', '%'.addcslashes($search, '\\%_').'%');
                // TCK-3081 — la référence d'un bail dont la personne est locataire, exacte, insensible à la casse.
                $q->orWhereExists(fn ($bail) => $bail->selectRaw('1')
                    ->from('leases')
                    ->join('customers', 'customers.id', '=', 'leases.tenant_id')
                    ->whereColumn('customers.user_id', 'users.id')
                    ->whereRaw(CaseInsensitive::sql('leases.reference_number').' = ?', [CaseInsensitive::fold($search)]));
            });
        }

        if ($status = $this->chaine($request, 'filter.status')) {
            $query->where('status', $status);
        }

        if ($role = $this->chaine($request, 'filter.role')) {
            // TCK-278 — Le rôle est matérialisé par les profils polymorphes
            // (cf. Règle 5). Filtrer via les relations correspondantes.
            match ($role) {
                'super_admin' => $query->whereHas('platformProfile', fn (Builder $q) => $q
                    ->whereNull('revoked_at')
                    ->where('level', PlatformProfileLevel::SuperAdmin->value)),
                'agency_admin' => $query->whereHas('agencyAdminProfiles'),
                'agent' => $query->whereHas('agentProfiles'),
                'owner' => $query->whereHas('ownerProfiles'),
                'service_provider' => $query->whereHas('serviceProviderProfile'),
                // TCK-1852 (P186.01) — le rôle dérivé `tenant`, par la règle de
                // `hasActiveTenantLease()` (TCK-492) : un bail en cours, préavis compris.
                // `leases.status` qualifié : `customers` porte aussi un `status` (piège n° 7).
                // `customer` n'est pas servi : chaque compte en est un, le filtre vaudrait « Tous ».
                'tenant' => $query->whereHas('tenantLeases', fn (Builder $q) => $q
                    ->whereIn('leases.status', User::ACTIVE_TENANT_LEASE_STATUSES)),
                default => $query->whereRaw('1 = 0'),
            };
        }

        if ($agencyId = $this->chaine($request, 'filter.agency_id')) {
            // P119.01 (TCK-1269) — la portée commune des trois listes de membres : l'administrateur
            // d'agence sans profil d'agent ni de bailleur y figure (TCK-277, TCK-1244).
            // P119.03 (TCK-1273) — une valeur non numérique rend 400, plus 500.
            ExactIdentifierFilter::exiger($agencyId, 'agency_id');
            $query->membreDe((int) $agencyId);
        }

        if ($request->has('filter.email_verified')) {
            $this->booleanFilter($request->query('filter')['email_verified'] ?? null)
                ? $query->whereNotNull('email_verified_at')
                : $query->whereNull('email_verified_at');
        }

        if ($request->has('filter.two_factor_enabled')) {
            $query->where('two_factor_enabled', $this->booleanFilter($request->query('filter')['two_factor_enabled'] ?? null));
        }

        // TCK-3081 — « récemment consultées » : les fiches que l'appelant a ouvertes dans les 30 derniers jours, d'après
        // le journal des consultations. Lire cette vue n'ouvre aucune fiche : elle ne trace rien.
        $vuesParMoi = filter_var($this->chaine($request, 'filter.viewed_by_me'), FILTER_VALIDATE_BOOLEAN);
        if ($vuesParMoi) {
            $consultations = Activity::query()
                ->where('log_name', PersonalDataAccessLogger::LOG_NAME)
                ->where('event', PersonalDataAccessLogger::EVENT)
                ->where('causer_type', $request->user()->getMorphClass())
                ->where('causer_id', $request->user()->getKey())
                ->where('subject_type', (new User)->getMorphClass())
                ->where('properties->surface', PersonalDataAccessLogger::SURFACE_USER_DETAIL)
                ->where('created_at', '>=', now()->subDays(self::VIEWED_BY_ME_DAYS))
                ->groupBy('subject_id')
                ->selectRaw('subject_id, max(created_at) as viewed_at');
            $query->joinSub($consultations, 'vues', fn ($join) => $join->on('vues.subject_id', '=', 'users.id'))
                ->select('users.*');
        }

        // TCK-3081 — les états (verrou en cours, bloqué, sans double authentification, téléphone non vérifié) : les
        // compteurs ignorent le filtre d'état qu'ils comptent, et gardent tous les autres.
        $counts = [];
        foreach (self::STATES as $etat) {
            $counts[$etat] = $this->appliquerEtat(clone $query, $etat)->count();
        }
        $etat = $this->chaine($request, 'filter.state');
        if ($etat !== '') {
            in_array($etat, self::STATES, true) ? $this->appliquerEtat($query, $etat) : $query->whereRaw('1 = 0');
        }

        $sort = $this->chaine($request, 'sort', '-created_at');
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $field = ltrim($sort, '-');
        $sorts = ['created_at', 'first_name', 'last_name', 'email', 'status', 'last_login_at'];
        $field = in_array($field, $sorts, true) ? $field : 'created_at';
        // TCK-1136 (P87.01) — prénom et nom en `COLLATE "und-x-icu"` (ADR-0025, amendement du
        // 2026-10-19), et `id` en départage : deux homonymes ne changent plus de page d'une requête
        // à l'autre.
        if ($vuesParMoi) {
            $query->orderByDesc('vues.viewed_at');
        } else {
            in_array($field, ['first_name', 'last_name'], true)
                ? (new CollatedNameSort)($query, $direction === 'desc', 'users.'.$field)
                : $query->orderBy('users.'.$field, $direction);
        }
        $query->orderBy('users.id');

        $paginator = $query->paginate(min(max((int) $request->query('per_page', 20), 1), 100));
        $users = $paginator->getCollection()->load([
            'agentProfiles.agency',
            'ownerProfiles.agency',
            'agencyAdminProfiles.agency',
            'serviceProviderProfile',
            'platformProfile',
        ]);
        $this->attachRoleRows($users);
        // TCK-3081 — « qui est cette personne ? », par lot.
        app(PersonWho::class)->attach($users);

        return $this->paginated($paginator, UserListResource::collection($users)->resolve($request), array_filter([
            'counts' => $counts,
            'total_users' => $vuesParMoi ? User::query()->count() : null,
        ], fn ($v) => $v !== null));
    }

    /** TCK-3081 — `filter[state]`, une valeur par état ; une valeur inconnue ne rend rien. */
    private const STATES = ['locked', 'blocked', 'no_2fa', 'phone_unverified'];

    /** TCK-3081 — la fenêtre de « récemment consultées ». */
    private const VIEWED_BY_ME_DAYS = 30;

    private function appliquerEtat(Builder $query, string $etat): Builder
    {
        return match ($etat) {
            // Le verrou du mot de passe qui court encore (`LoginLock`) ; un `locked_at` échu n'en est plus un.
            'locked' => $query->whereRaw(PersonWho::lockedSql(), [PersonWho::lockedSince()]),
            'blocked' => $query->where('users.status', UserStatus::Blocked->value),
            'no_2fa' => $query->where('users.two_factor_enabled', false),
            'phone_unverified' => $query->whereNotNull('users.phone')->whereNull('users.phone_verified_at'),
        };
    }

    public function show(Request $request, User $user, PersonalDataAccessLogger $accessLog): JsonResponse
    {
        // TCK-601 (ADR-0044 §4) — ouvrir une fiche est une consultation de données personnelles.
        $accessLog->record($request->user(), $user, PersonalDataAccessLogger::SURFACE_USER_DETAIL);
        $user->load([
            'agentProfiles.agency',
            'ownerProfiles.agency',
            'agencyAdminProfiles.agency',
            'serviceProviderProfile',
            'platformProfile',
        ]);
        $this->attachRoleRows(collect([$user]));
        $this->attachDossier($request->user(), $user);

        return $this->json([
            'data' => (new UserDetailResource($user))->resolve($request),
        ]);
    }

    public function sessions(Request $request, User $user, PersonalDataAccessLogger $accessLog): JsonResponse
    {
        $accessLog->record($request->user(), $user, PersonalDataAccessLogger::SURFACE_USER_SESSIONS);
        $tokens = $user->tokens()
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->orderByDesc('last_used_at')
            ->orderByDesc('created_at')
            ->orderByDesc('id') // TCK-1292 — sans lui, une session égale peut sauter d'une page à l'autre
            ->paginate(min(max((int) $request->query('per_page', 20), 1), 100));

        return $this->json([
            'data' => $tokens->getCollection()->map(fn (PersonalAccessToken $token) => [
                'id' => $token->id,
                'name' => $token->name,
                'last_used_at' => $this->instant($token->last_used_at),
                'ip' => null,
                'user_agent' => null,
                'created_at' => $this->instant($token->created_at),
                'expires_at' => $this->instant($token->expires_at),
            ])->values()->all(),
            'meta' => $this->paginationMeta($tokens),
        ]);
    }

    public function activity(Request $request, User $user, PersonalDataAccessLogger $accessLog, ActivityLabels $labels): JsonResponse
    {
        // TCK-3081 — `filter[side]` sépare ce que la personne a fait (`self`, impersonation comprise et marquée) de ce
        // que l'équipe a fait sur elle (`team` : causé par un opérateur, retiré compris, consultations de sa fiche
        // comprises). Sans lui : le comportement d'avant, les deux mêlés, pour ne casser aucun appelant.
        $cote = $this->chaine($request, 'filter.side');
        $query = QueryBuilder::for(Activity::query(), $request)
            ->where(function ($q) use ($user, $cote): void {
                $parLaPersonne = fn ($inner) => $inner
                    ->where('causer_type', User::class)
                    ->where('causer_id', $user->id);
                $surLaPersonne = fn ($inner) => $inner
                    ->where('subject_type', User::class)
                    ->where('subject_id', $user->id);
                match ($cote) {
                    'self' => $q->where($parLaPersonne),
                    'team' => $q->where($surLaPersonne)
                        ->where('causer_type', User::class)
                        ->where('causer_id', '<>', $user->id)
                        ->whereIn('causer_id', PlatformProfile::query()->select('user_id')),
                    default => $q->where($parLaPersonne)->orWhere($surLaPersonne),
                };
            })
            ->allowedFilters(
                AllowedFilter::exact('event'),
                // Lu par le `match` ci-dessus ; déclaré pour que spatie ne le refuse pas.
                AllowedFilter::callback('side', fn () => null),
                // P119.02 (TCK-1271) — une date seule couvre le jour entier, comme au journal de l'agence.
                AllowedFilter::custom('date_from', new DateBoundaryFilter('created_at', false)),
                AllowedFilter::custom('date_to', new DateBoundaryFilter('created_at', true)),
            )
            ->allowedSorts('created_at', 'event')
            ->defaultSort('-created_at');

        $activity = $query->paginate(min(max((int) $request->query('per_page', 20), 1), 100));
        // Tracé APRÈS la lecture : la page rendue montre le journal tel qu'il était à l'ouverture,
        // la trace de cette consultation-ci paraît à la suivante.
        $accessLog->record($request->user(), $user, PersonalDataAccessLogger::SURFACE_USER_ACTIVITY);

        // TCK-600 (ADR-0055 §5) — « via impersonation par X » : l'opérateur qui lisait en tant que
        // la cible quand l'activité s'est écrite. Une requête pour la page, pas une par entrée.
        $operateurs = User::withTrashed()
            ->whereIn('id', $activity->getCollection()->pluck('impersonator_id')->filter()->unique()->values())
            ->get(['id', 'first_name', 'last_name'])
            ->keyBy('id');

        if (in_array($cote, ['self', 'team'], true)) {
            return $this->json([
                'data' => $labels->resolve($activity->getCollection()),
                'meta' => $this->paginationMeta($activity),
            ]);
        }

        return $this->json([
            'data' => $activity->getCollection()->map(fn (Activity $log) => [
                'id' => $log->id,
                'log_name' => $log->log_name,
                'event' => $log->event,
                'description' => $log->description,
                'causer_type' => $log->causer_type,
                'causer_id' => $log->causer_id,
                'subject_type' => $log->subject_type,
                'subject_id' => $log->subject_id,
                'properties' => PropertyRedactor::redact($log->properties, $log->subject_type),
                'impersonator' => $log->impersonator_id === null ? null : [
                    'id' => (int) $log->impersonator_id,
                    'name' => $operateurs->get($log->impersonator_id)?->full_name,
                ],
                'created_at' => $this->instant($log->created_at),
            ])->values()->all(),
            'meta' => $this->paginationMeta($activity),
        ]);
    }

    /**
     * TCK-3081 — la fiche de dépannage : baux en cours (locataire), et — au seul `super_admin`, le registre lui est
     * réservé — demandes de droits, exports, effacement planifié et consultation possible ou non (par les gardes
     * mêmes d'`ImpersonationService::start`). Pour `support`, ces clés sont ABSENTES, pas vides.
     */
    private function attachDossier(User $viewer, User $user): void
    {
        $baux = Lease::query()
            ->join('customers', 'customers.id', '=', 'leases.tenant_id')
            ->where('customers.user_id', $user->id)
            ->whereIn('leases.status', User::ACTIVE_TENANT_LEASE_STATUSES)
            ->with(['agency:id,name', 'property:id,title'])
            ->orderBy('leases.id')
            ->get(['leases.id', 'leases.reference_number', 'leases.agency_id', 'leases.property_id', 'leases.status']);
        $dossier = ['leases' => $baux->map(fn (Lease $bail) => [
            'id' => $bail->id,
            'reference_number' => $bail->reference_number,
            'agency' => $bail->agency === null ? null : ['id' => $bail->agency->id, 'name' => $bail->agency->name],
            'property_label' => $bail->property?->title,
            'status' => $bail->status?->value,
        ])->values()->all()];

        $user->setAttribute('admin_operator', $user->platformProfile !== null && $user->platformProfile->isActive() ? [
            'level' => $user->platformProfile->level?->value,
            'granted_at' => BaseResource::instantOnWire($user->platformProfile->granted_at),
        ] : null);

        if ($viewer->agitEnConsole()) {
            $dossier['privacy_requests'] = PrivacyRequest::query()->where('user_id', $user->id)
                ->orderByDesc('received_at')->orderByDesc('id')->get()
                ->map(fn (PrivacyRequest $demande) => [
                    'id' => $demande->id,
                    'type' => $demande->type?->value,
                    'status' => $demande->status?->value,
                    'due_at' => BaseResource::instantOnWire($demande->due_at),
                ])->values()->all();
            $dossier['data_exports'] = DataExport::query()->where('user_id', $user->id)
                ->orderByDesc('created_at')->orderByDesc('id')->get()
                ->map(fn (DataExport $export) => [
                    'id' => $export->id,
                    'status' => $export->status?->value,
                    'created_at' => BaseResource::instantOnWire($export->created_at),
                    'expires_at' => BaseResource::instantOnWire($export->expires_at),
                ])->values()->all();
            $effacement = AccountDeletionRequest::query()->where('user_id', $user->id)->whereNull('executed_at')->latest('id')->first();
            $dossier['erasure'] = $effacement === null ? null : [
                'scheduled_for' => BaseResource::instantOnWire($effacement->scheduled_for),
                'cancellable_until' => BaseResource::instantOnWire($effacement->scheduled_for),
            ];

            $refus = app(ImpersonationService::class)->refusal($viewer, $user);
            $user->setAttribute('admin_impersonation', ['can' => $refus === null, 'refusal' => $refus]);
        }

        $user->setAttribute('admin_attachments', $dossier);
    }

    /**
     * TCK-278 — Reconstruit la liste `(role, team_id)` à partir des profils
     * polymorphes (cf. Règle 5). `team_id` = `agency_id` du profil ; null
     * pour `super_admin` (PlatformProfile global) et pour service_provider
     * (rattachement user-scoped).
     */
    private function attachRoleRows($users): void
    {
        $users->each(function (User $user): void {
            $rows = [];

            if ($user->platformProfile && $user->platformProfile->isActive()
                && $user->platformProfile->level === PlatformProfileLevel::SuperAdmin) {
                $rows[] = ['name' => 'super_admin', 'team_id' => null];
            }
            // TCK-3081 — chaque agence nommée (fini « agence 1 »).
            foreach ($user->agencyAdminProfiles ?? [] as $profile) {
                $rows[] = ['name' => 'agency_admin', 'team_id' => $profile->agency_id, 'agency_name' => $profile->agency?->name];
            }
            foreach ($user->agentProfiles ?? [] as $profile) {
                $rows[] = ['name' => 'agent', 'team_id' => $profile->agency_id, 'agency_name' => $profile->agency?->name];
            }
            foreach ($user->ownerProfiles ?? [] as $profile) {
                $rows[] = ['name' => 'owner', 'team_id' => $profile->agency_id, 'agency_name' => $profile->agency?->name];
            }
            if ($user->serviceProviderProfile) {
                $rows[] = ['name' => 'service_provider', 'team_id' => null];
            }

            $user->admin_role_rows = $rows;
        });
    }

    /**
     * P216.01 (TCK-2120) — une valeur en liste est lue comme une valeur absente (TCK-1407,
     * TCK-1866), et non castée : `$request->string()` rendait 500 « Array to string conversion ».
     */
    private function chaine(Request $request, string $cle, string $defaut = ''): string
    {
        $valeur = $request->input($cle, $defaut);

        // ADR-0075 — une liste vaut le défaut ; une chaîne vide (devenue `null`) reste vide.
        return $valeur === null ? '' : trim(ParametreUnique::valeur($valeur) ?? $defaut);
    }

    private function booleanFilter(mixed $value): bool
    {
        return filter_var($value, FILTER_VALIDATE_BOOLEAN);
    }
}
