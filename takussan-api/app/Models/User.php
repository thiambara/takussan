<?php

namespace App\Models;

use App\Http\Includes\AgencyScopedRelationship;
use App\Models\Concerns\HasMediaConversions;
use App\Models\Concerns\HasProfiles;
use App\Models\Concerns\HasQueryBuilder;
use App\Models\Concerns\HydratationRapide;
use App\Models\Concerns\RefusesImpossibleRouteKeys;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\EmailFrequency;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Notifications\RegistrationConfirmationNotification;
use App\Notifications\ResetPasswordNotification;
use App\Rules\PersonnelDeLAgence;
use App\Services\Auth\AccessTokenGate;
use App\Services\Auth\SessionTokenIssuer;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Profiles\ActiveProfileResolver;
use App\Services\Property\FormerAccountPhoneContacts;
use App\Services\Property\PropertyContactNumbers;
use App\Services\Public\PublicProfileFacts;
use App\Services\Public\PublicSlugService;
use App\Sorts\CollatedNameSort;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use App\Support\Plateforme\ConsoleCourante;
use App\Support\Query\DepartageQueryBuilder;
use App\Support\Query\InclusionLueParLeControleur;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Contracts\Translation\HasLocalePreference;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\HasOneThrough;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Http\Request;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;
use Laravel\Scout\Searchable;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedInclude;
use Spatie\QueryBuilder\AllowedSort;
use Spatie\QueryBuilder\QueryBuilder;

class User extends Authenticatable implements HasLocalePreference, HasMedia, MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasProfiles, HasQueryBuilder, HydratationRapide, InteractsWithMedia, LogsActivity, Notifiable, RefusesImpossibleRouteKeys, Searchable, SoftDeletes;

    use HasMediaConversions {
        HasMediaConversions::registerMediaConversions insteadof InteractsWithMedia;
    }

    protected $fillable = [
        'username', 'first_name', 'last_name', 'status',
        'email', 'password', 'phone',
        'bio', 'preferred_language', 'timezone',
        'last_login_at', 'added_by_id',
        'google_id', 'facebook_id', 'apple_id',
        'two_factor_enabled', 'two_factor_secret', 'two_factor_recovery_codes',
        'force_2fa_at_first_login',
        // TCK-2926 (ADR-0124) — la dernière connexion (famille d'appareil, ville seule) et la date de la 2FA.
        'last_login_device', 'last_login_city', 'two_factor_enabled_at',
        'phone_verified_at',
        // TCK-633 (lot C) — les cases seulement (WhatsApp, et l'affichage du second numéro, TCK-3326). `secondary_phone*` et `terms_*` ne sont
        // PAS assignables en masse : leurs écrivains (`PhoneVerificationService`,
        // `PublishReadiness`) passent par `forceFill`.
        'phone_whatsapp', 'secondary_phone_whatsapp', 'secondary_phone_on_listings',
        'notifications_email_enabled', 'notifications_push_enabled', 'notifications_sms_enabled',
        'email_frequency', 'digest_send_at', 'digest_day_of_week',
        'metadata',
        'preferences',
        'deletion_requested_at',
        // TCK-142 — kept fillable so the legacy `agency_id` mutator gets a
        // chance to run during `update()` / `fill()`. The mutator itself
        // never writes to the (now-dropped) column; it just maps the value
        // onto an OwnerProfile row.
        'agency_id',
    ];

    protected $hidden = [
        'password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes',
    ];

    /**
     * Normalize email to lowercase on every write so the unique index and
     * all lookups are case-insensitive by construction.
     */
    public function setEmailAttribute(?string $value): void
    {
        $this->attributes['email'] = $value !== null
            ? CaseInsensitive::fold(trim($value))
            : null;
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'phone_verified_at' => 'datetime',
            'phone_whatsapp' => 'boolean',
            'secondary_phone_verified_at' => 'datetime',
            'secondary_phone_whatsapp' => 'boolean',
            'secondary_phone_on_listings' => 'boolean',
            'terms_accepted_at' => 'datetime',
            'last_login_at' => 'datetime',
            'deletion_requested_at' => 'datetime',
            'password_set_at' => 'datetime',
            'password' => 'hashed',
            'status' => UserStatus::class,
            'two_factor_enabled' => 'boolean',
            // TCK-2926 (ADR-0124) — posée par `booted()` quand `two_factor_enabled` change.
            'two_factor_enabled_at' => 'datetime',
            'two_factor_secret' => 'encrypted',
            'two_factor_recovery_codes' => 'encrypted',
            'force_2fa_at_first_login' => 'boolean',
            'notifications_email_enabled' => 'boolean',
            'notifications_push_enabled' => 'boolean',
            'notifications_sms_enabled' => 'boolean',
            'email_frequency' => EmailFrequency::class,
            'metadata' => 'array',
            'preferences' => 'array',
            // TCK-2506 — HORS `$fillable` : seul le compte lui-même change sa préférence
            // (`MeController::update`), ni l'agence ni la plateforme par un remplissage en masse.
            'listed_in_public_directory' => 'boolean',
        ];
    }

    /**
     * TCK-272 — le compte a-t-il un mot de passe que son propriétaire
     * CONNAÎT ? `users.password` est NOT NULL et toujours renseigné, mais
     * quatre chemins de création y écrivent une valeur machine
     * (`Str::random()` / `Str::password()`) que personne n'a jamais vue :
     * OAuth, invitation acceptée sans mot de passe, provisioning d'agence.
     * Pour ces comptes, `Hash::check` échoue quoi qu'on tape — d'où le
     * step-up alternatif par code e-mail.
     *
     * `password_set_at` est délibérément HORS `$fillable` : il n'est jamais
     * écrit depuis un payload, seulement par {@see markPasswordAsSet()}.
     */
    public function hasUsablePassword(): bool
    {
        return $this->password_set_at !== null;
    }

    /**
     * TCK-272 — à appeler sur les seuls chemins où l'utilisateur CHOISIT
     * lui-même son mot de passe (inscription, reset, acceptation
     * d'invitation avec mot de passe). Jamais sur un mot de passe machine.
     */
    public function markPasswordAsSet(): void
    {
        $this->forceFill(['password_set_at' => now()])->save();
    }

    protected static array $requestFilterable = ['status', 'added_by_id'];

    /**
     * `first_name` et `last_name` se trient à part, par {@see self::nameSorts()} (TCK-1136).
     * `last_login_at` : la colonne « Dernière connexion » de l'équipe d'agence (TCK-1280).
     */
    protected static array $requestSortable = ['id', 'created_at', 'email', 'status', 'last_login_at'];

    /**
     * TCK-1136 (P87.01) — prénom et nom se trient en `COLLATE "und-x-icu"` (ADR-0025, amendement du
     * 2026-10-19) : sous `--locale=C`, une minuscule ou une initiale accentuée passait après « Z ».
     * Partagé par les trois listes blanches du modèle et par les tris écrits à la main.
     *
     * @return list<AllowedSort>
     */
    public static function nameSorts(): array
    {
        return [
            AllowedSort::custom('first_name', new CollatedNameSort, 'users.first_name'),
            AllowedSort::custom('last_name', new CollatedNameSort, 'users.last_name'),
        ];
    }

    /**
     * Les tris déclarés, plus prénom et nom par {@see self::nameSorts()}.
     *
     * @param  Builder<static>|null  $baseQuery
     */
    public static function buildQuery(?Builder $baseQuery = null, ?Request $request = null): QueryBuilder
    {
        return DepartageQueryBuilder::for($baseQuery ?? static::class, $request)
            ->allowedFilters(...static::getAllowedQueryFilters())
            ->allowedFields(...static::getAllAllowedQueryFields())
            ->allowedSorts(...static::$requestSortable, ...static::nameSorts())
            ->allowedIncludes(...static::getAllowedQueryIncludes());
    }

    /**
     * TCK-147 / TCK-278 — expose les relations de profil pour rendre la
     * colonne « rôle » côté UI sans round-trip supplémentaire.
     * `agencyAdminProfiles` ajouté pour que la console équipe (TCK-277)
     * affiche correctement les admins.
     */
    protected static array $requestLoadable = ['agentProfiles', 'ownerProfiles', 'agencyAdminProfiles', 'platformProfile'];

    /**
     * TCK-147 / TCK-278 — `?filter[role]=agent|agency_admin|owner` est
     * désormais résolu via les profils polymorphes plutôt que la relation
     * spatie `roles`. Le mapping rôle → profil est figé ici (les profils
     * sont la source de vérité depuis TCK-278).
     */
    protected static function customQueryFilters(): array
    {
        return [self::roleFilter(null)];
    }

    /**
     * TCK-665 (piste P03.02) — la liste d'équipe d'une agence (`GET /api/users`, hors super-admin).
     *
     * Même liste blanche que {@see HasQueryBuilder::buildQuery()}, à trois écarts près, tous bornés
     * à `$agencyId` : les profils inclus (`agentProfiles`, `ownerProfiles`, `agencyAdminProfiles`)
     * ne portent que ceux de l'agence ; `include=platformProfile` est refusé (400), être opérateur
     * de la plateforme ne se lit pas depuis une agence ; `filter[role]` juge le rôle DANS l'agence.
     * TCK-2670 — et `filter[assignable]=1`, le personnel en exercice, comme la liste des membres.
     * Sans cela, la base bornée par le contrôleur laissait sortir, par la personne listée, ses
     * profils des autres agences — licence, commission, revenus, `metadata`.
     *
     * @param  Builder<static>  $base
     */
    public static function buildAgencyTeamQuery(Builder $base, Request $request, int $agencyId): QueryBuilder
    {
        $filters = array_filter(
            static::getAllowedQueryFilters(),
            fn (AllowedFilter $filter) => $filter->getName() !== 'role',
        );

        $includes = array_map(
            fn (string $rel) => AllowedInclude::custom($rel, new AgencyScopedRelationship($agencyId)),
            ['agentProfiles', 'ownerProfiles', 'agencyAdminProfiles'],
        );
        // TCK-2665 — `include=team_summary` : ce que chaque membre porte dans l'agence, lu par
        // `UserAdminController` (`TeamMemberSummary`), en une requête par indicateur pour la page.
        $includes[] = AllowedInclude::custom('team_summary', new InclusionLueParLeControleur);

        return DepartageQueryBuilder::for($base, $request)
            ->allowedFilters(...[
                ...array_values($filters),
                self::teamRoleFilter($agencyId),
                self::assignableFilter($agencyId),
                // TCK-2667 — la pastille « Absents » : la liste des membres qu'une absence remplace.
                AllowedFilter::callback('absent', function (Builder $q, mixed $value) use ($agencyId) {
                    if (filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
                        $q->absentDansLAgence($agencyId);
                    }
                }),
            ])
            ->allowedFields(...static::getAllAllowedQueryFields())
            ->allowedSorts(...static::$requestSortable, ...static::nameSorts())
            ->allowedIncludes(...$includes);
    }

    /**
     * TCK-2506 — qui paraît dans l'annuaire public « Agents & propriétaires » : un agent EN
     * EXERCICE, toujours, ou un compte qui l'a choisi (`listed_in_public_directory`). Un
     * propriétaire particulier n'y est donc listé que sur option.
     *
     * « En exercice » est la règle de {@see PublicProfileFacts::rolesPublics()}, écrite en SQL :
     * un `AgentProfile` actif, ou un `AgencyAdminProfile` actif d'une agence `standard` (l'admin
     * d'un espace `individual` en est l'hôte, pas un agent — TCK-1077). Les deux doivent dire la
     * même chose : un compte présenté `agent` par l'un est listé par l'autre.
     *
     * @param  Builder<static>  $query
     */
    public function scopeVisibleDansLAnnuairePublic(Builder $query): void
    {
        $query->where(fn (Builder $q) => $q
            ->where('users.listed_in_public_directory', true)
            ->orWhereHas('agentProfiles', fn (Builder $p) => $p->active())
            ->orWhereHas('agencyAdminProfiles', fn (Builder $p) => $p->active()
                ->whereHas('agency', fn (Builder $a) => $a->where('kind', AgencyKind::Standard->value))));
    }

    /**
     * P120.02 (TCK-1244) — « personne qui tient un profil dans l'agence » : agent, bailleur ou
     * administrateur, sans statut. Les trois branches de `UserAdminController` (TCK-277) : le
     * passage à `agency_admin` supprime les profils d'agent et de bailleur, et un admin pur sortait
     * de la liste des membres et de l'équipe de la console.
     *
     * @param  Builder<static>  $query
     */
    public function scopeMembreDe(Builder $query, int $agencyId): void
    {
        $inAgency = fn (Builder $p) => $p->where('agency_id', $agencyId);

        $query->where(fn (Builder $q) => $q
            ->whereHas('agentProfiles', $inAgency)
            ->orWhereHas('ownerProfiles', $inAgency)
            ->orWhereHas('agencyAdminProfiles', $inAgency));
    }

    /**
     * TCK-2665, TCK-2667 — le membre est ABSENT dans l'agence : une absence active l'y remplace
     * (`RoleDelegation::absences()->active()`, la règle de `TeamTodayService`). Lu par la pastille
     * « Absents » (`meta.counts.absent`) et par `filter[absent]=1` de la liste de l'équipe.
     *
     * @param  Builder<static>  $query
     */
    public function scopeAbsentDansLAgence(Builder $query, int $agencyId): void
    {
        $query->whereExists(fn ($q) => $q->selectRaw('1')
            ->from('role_delegations')
            ->whereColumn('role_delegations.replaces_user_id', 'users.id')
            ->where('role_delegations.agency_id', $agencyId)
            ->whereIn('role_delegations.id', RoleDelegation::query()->absences()->active()->select('id')));
    }

    /**
     * P88.03 (TCK-1096) — la liste des membres d'une agence (`GET /api/agencies/{id}/members`).
     *
     * La liste blanche de {@see HasQueryBuilder::buildQuery()}, à deux écarts près :
     * `filter[role]` (`agent`, `agency_admin`, `owner`) juge le profil DANS l'agence, sans statut,
     * pour que l'onglet d'équipe garde les suspendus et ne présente pas comme agent un bailleur qui
     * ne l'est qu'ailleurs ; `filter[assignable]=1` ne garde que le personnel joignable, la règle de
     * {@see PersonnelDeLAgence::estPersonnel()} écrite en SQL, pour les sélecteurs de cible.
     *
     * @param  Builder<static>  $base
     */
    public static function buildAgencyMembersQuery(Builder $base, Request $request, int $agencyId): QueryBuilder
    {
        $filters = array_filter(
            static::getAllowedQueryFilters(),
            fn (AllowedFilter $filter) => $filter->getName() !== 'role',
        );
        $inAgency = fn (Builder $p) => $p->where('agency_id', $agencyId);

        // P120.02 (TCK-1244) — plusieurs rôles séparés par une virgule se lisent en OU :
        // `filter[role]=agent,owner` rend la condition de `RoleDelegationService::create`
        // (profil d'agent ou de bailleur, sans statut), pour les candidats à une délégation.
        $role = AllowedFilter::callback(
            'role',
            fn (Builder $q, string|array $value) => $q->where(function (Builder $w) use ($value, $inAgency) {
                foreach ((array) $value as $role) {
                    match ($role) {
                        'agent' => $w->orWhereHas('agentProfiles', $inAgency),
                        'agency_admin' => $w->orWhereHas('agencyAdminProfiles', $inAgency),
                        'owner' => $w->orWhereHas('ownerProfiles', $inAgency),
                        default => $w->orWhereRaw('1 = 0'),
                    };
                }
            }),
        );

        return DepartageQueryBuilder::for($base, $request)
            ->allowedFilters(...[...array_values($filters), $role, self::assignableFilter($agencyId)])
            ->allowedFields(...static::getAllAllowedQueryFields())
            ->allowedSorts(...static::$requestSortable, ...static::nameSorts())
            ->allowedIncludes(...static::getAllowedQueryIncludes());
    }

    /**
     * `filter[assignable]=1` — le personnel joignable de `$agencyId` : la règle de
     * {@see PersonnelDeLAgence::estPersonnel()} écrite en SQL (profil d'agent ou d'admin ACTIF dans
     * l'agence, ou délégation EN VIGUEUR de l'un de ces rôles — `enVigueur()`, celle
     * d'`isStaffAt()` : active ET portée par un profil d'agence actif du délégué, sans quoi la liste
     * proposait un délégué que l'écriture refuse par 422 (TCK-2589) ; compte ni bloqué ni supprimé). Partagé
     * par la liste des membres (sélecteurs de cible, TCK-1096) et par celle de l'équipe (TCK-2670 :
     * la fiche de l'agence compte, parmi eux, qui n'a pas activé la double authentification que
     * l'agence leur exige — jamais un bailleur, `TwoFactorRequirement`).
     */
    private static function assignableFilter(int $agencyId): AllowedFilter
    {
        $inAgency = fn (Builder $p) => $p->where('agency_id', $agencyId);

        return AllowedFilter::callback(
            'assignable',
            function (Builder $q, mixed $value) use ($inAgency) {
                if (! filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
                    return;
                }
                $actif = fn (Builder $p) => $inAgency($p)->active();
                $q->whereNotIn('users.status', [UserStatus::Blocked->value, UserStatus::Deleted->value])
                    ->where(fn (Builder $w) => $w
                        ->whereHas('agentProfiles', $actif)
                        ->orWhereHas('agencyAdminProfiles', $actif)
                        ->orWhereHas('roleDelegations', fn (Builder $d) => $inAgency($d)
                            ->whereIn('role', [AgencyRoleBaseType::Agent->value, AgencyRoleBaseType::AgencyAdmin->value])
                            ->enVigueur()));
            },
        );
    }

    /**
     * `filter[role]` — le rôle se lit sur les profils polymorphes. `$agencyId` non nul : le profil
     * doit être tenu DANS cette agence (le prestataire, par une collaboration avec elle), et
     * `super_admin` ne rend personne.
     */
    private static function roleFilter(?int $agencyId): AllowedFilter
    {
        return AllowedFilter::callback(
            'role',
            // P216.05 (TCK-2244, ADR-0075 § 2) — un rôle inconnu rend déjà aucune ligne : une liste,
            // lue absente, tombe dans le même `default`, au lieu d'un TypeError.
            fn (Builder $q, mixed $value) => self::appliquerRole($q, ParametreUnique::valeur($value), $agencyId),
        );
    }

    /**
     * TCK-2665 — `filter[role]` de l'équipe d'une agence : plusieurs rôles séparés par une virgule
     * se lisent en OU (`agent,agency_admin` : les collaborateurs, sans les bailleurs), comme
     * `filter[role]` des membres ({@see self::buildAgencyMembersQuery()}). Chaque rôle est jugé par
     * {@see self::appliquerRole()} ; un rôle inconnu n'ajoute aucune ligne.
     */
    private static function teamRoleFilter(int $agencyId): AllowedFilter
    {
        return AllowedFilter::callback(
            'role',
            fn (Builder $q, mixed $value) => $q->where(function (Builder $w) use ($value, $agencyId) {
                foreach ((array) $value as $role) {
                    $w->orWhere(fn (Builder $un) => self::appliquerRole($un, is_string($role) ? $role : null, $agencyId));
                }
            }),
        );
    }

    /** Un rôle lu sur les profils polymorphes (TCK-2665 : la règle de `roleFilter()`, extraite). */
    private static function appliquerRole(Builder $q, ?string $role, ?int $agencyId): Builder
    {
        $inAgency = fn (Builder $p) => $agencyId === null ? $p : $p->where('agency_id', $agencyId);

        return match ($role) {
            'agent' => $q->whereHas('agentProfiles', $inAgency),
            'agency_admin' => $q->whereHas('agencyAdminProfiles', $inAgency),
            'owner' => $q->whereHas('ownerProfiles', $inAgency),
            'service_provider' => $agencyId === null
                ? $q->whereHas('serviceProviderProfile')
                : $q->whereHas('serviceProviderProfile.agencyCollaborations', $inAgency),
            'super_admin' => $agencyId === null
                ? $q->whereHas('platformProfile', fn (Builder $pp) => $pp
                    ->whereNull('revoked_at')
                    ->where('level', PlatformProfileLevel::SuperAdmin->value))
                : $q->whereRaw('1 = 0'),
            default => $q->whereRaw('1 = 0'),
        };
    }

    protected static array $requestSearchFields = ['first_name', 'last_name', 'email', 'username', 'phone'];

    protected static array $queryFields = [
        'id', 'username', 'first_name', 'last_name', 'email', 'phone',
        'status', 'bio', 'preferred_language',
        'timezone', 'last_login_at', 'created_at', 'updated_at',
    ];

    public function getFullNameAttribute(): string
    {
        return trim("{$this->first_name} {$this->last_name}");
    }

    /**
     * TCK-815 (P38.06) — le nom d'un compte montré à un autre compte (expéditeur d'un message,
     * inviteur d'un groupe, destinataire d'un contact d'annonce) : prénom et nom, puis
     * `username`, puis « — ». **Jamais l'adresse e-mail** : c'est une coordonnée, et la règle de
     * `ConversationResource` (le nom et l'avatar, jamais les coordonnées) vaut pour ces chemins.
     */
    /**
     * TCK-2519 — le segment de l'URL `/agents/{slug}` de cette personne : le slug au nom quand il
     * est posé, le `username` sinon. TOUT émetteur de `owner.slug` / `agent.slug` passe par ici —
     * aucun ne sert plus `username` quand `public_slug` existe.
     */
    public function slugDeFiche(): ?string
    {
        $slug = $this->public_slug ?? null;

        return is_string($slug) && $slug !== '' ? $slug : $this->username;
    }

    public function nameWithoutContact(): string
    {
        $full = trim(($this->first_name ?? '').' '.($this->last_name ?? ''));
        if ($full !== '') {
            return $full;
        }

        $username = trim((string) ($this->username ?? ''));

        return $username !== '' ? $username : '—';
    }

    /**
     * TCK-281 — n'indexe que l'id et les champs de `$requestSearchFields`.
     * Le mot de passe, les secrets 2FA, `metadata` et les jetons ne partent
     * JAMAIS vers Meilisearch : l'index est un second magasin, hors de la base.
     *
     * @return array<string,mixed>
     */
    public function toSearchableArray(): array
    {
        return [
            'id' => $this->id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'email' => $this->email,
            'username' => $this->username,
            'phone' => $this->phone,
        ];
    }

    public function shouldBeSearchable(): bool
    {
        return ! $this->trashed();
    }

    /**
     * TCK-633 (lot C, tour 3) — décision de la session sur D10 : **le seul numéro principal
     * qu'une surface publique peut servir**, et le seul point où la règle s'écrit. Un numéro non
     * vérifié n'est servi au public nulle part — ni par `…/contact` d'un bien
     * (`PropertyContactNumbers`), ni par la fiche `/agents/{slug}`
     * (`PublicAgentController::show()`). Toute surface publique neuve passe par ici ;
     * `tests/Feature/Public/NumeroPublieVerifieTest.php` balaie toutes les routes `GET
     * api/public/*` et rougit sur la première qui servirait un numéro non vérifié.
     */
    public function numeroPrincipalPublic(): ?string
    {
        return is_string($this->phone) && $this->phone !== '' && $this->phone_verified_at !== null
            ? $this->phone
            : null;
    }

    /**
     * TCK-2576 — le numéro principal PUBLIÉ est-il déclaré WhatsApp ? Même règle que la fiche d'un
     * bien ({@see PropertyContactNumbers::hasWhatsApp()}, qui l'appelle) :
     * un numéro non vérifié n'est jamais présenté comme WhatsApp.
     */
    public function principalPublicSurWhatsApp(): bool
    {
        return $this->numeroPrincipalPublic() !== null && (bool) $this->phone_whatsapp;
    }

    /**
     * Le second numéro (TCK-633, lot C) : servi seulement s'il est vérifié ET si la personne l'a choisi, « Afficher sur mes
     * annonces » (TCK-3326, P278.05). Le vérifier ne le publie pas.
     */
    public function numeroSecondairePublic(): ?string
    {
        return is_string($this->secondary_phone) && $this->secondary_phone !== '' && $this->secondary_phone_verified_at !== null
            && $this->secondary_phone_on_listings === true
            ? $this->secondary_phone
            : null;
    }

    /**
     * TCK-142 — agency attachment is now carried by polymorphic profiles. The
     * accessor preserves the legacy `$user->agency_id` property surface used
     * by policies, controllers and resources during the transition window.
     *
     * Resolution order (TCK-146):
     *   1. Active profile (set by `ResolveActiveProfile` middleware) — the
     *      authoritative HTTP-time answer.
     *   2. **Auto-bascule**: when the user holds *exactly one* agency-scoped
     *      profile, return that one. Mirrors the middleware's auto-pick for
     *      single-profile users and keeps jobs / console / listeners working.
     *   3. `null` — multi-profile users without an explicit context, and
     *      admins with no profile. Earlier the accessor fell back to the
     *      *first* of N profiles which silently leaked access across
     *      tenants; security-sensitive call-sites should now read
     *      `$user->activeProfile()?->agency_id` directly to be explicit.
     *
     * Returns null for users with no agency-scoped profile (admins).
     */
    public function getAgencyIdAttribute(): ?int
    {
        $active = $this->activeProfile();
        if ($active !== null && isset($active->agency_id)) {
            return $active->agency_id;
        }

        // Auto-bascule mirrors `ResolveActiveProfile` — exactly one agency
        // across all profiles. `profiles()` reuses eager-loaded relations
        // when available so a per-row authz check inside an index loop
        // doesn't fan out into N×3 queries.
        //
        // TCK-278 — Tolérer plusieurs profils dans la **même** agence
        // (ex. AgentProfile + OwnerProfile materialisés ensemble par les
        // fixtures de coexistence). Multi-agences reste null par sécurité.
        //
        // TCK-587 (ADR-0031 §3) — profils ACTIFS seulement, même règle que l'auto-bascule du
        // middleware : un profil suspendu ne donne plus d'agence, donc plus de périmètre.
        //
        // TCK-2800 — le middleware lie aussi un prestataire seul (aucune agence) : ce repli n'a
        // rien à mirer, il rend `null` pour lui comme avant.
        $profiles = $this->profiles()
            ->filter(fn ($p) => ActiveProfileResolver::isActiveProfile($p));
        $agencyIds = $profiles
            ->map(fn ($p) => isset($p->agency_id) ? (int) $p->agency_id : null)
            ->filter()
            ->unique()
            ->values();

        return $agencyIds->count() === 1 ? (int) $agencyIds->first() : null;
    }

    /**
     * TCK-587 (ADR-0031 §1) — l'agence du profil actif si l'utilisateur y est PERSONNEL (agent ou
     * admin actif, ou délégation active de ces rôles), sinon `null`. Relais de
     * {@see MembershipCapabilityResolver::staffAgencyId()} : c'est ce prédicat, et non
     * `$this->agency_id`, que lit toute clause qui ouvre le périmètre d'une agence — `agency_id`
     * est aussi celui d'un bailleur.
     */
    public function staffAgencyId(): ?int
    {
        return app(MembershipCapabilityResolver::class)->staffAgencyId($this);
    }

    /**
     * TCK-142 — Backward-compat write side: legacy callers and tests still
     * issue `$user->update(['agency_id' => X])` to attach a user to an
     * agency. Without a column to write to, that becomes a silent no-op
     * and downstream policies break. We shim the assignment by ensuring
     * an OwnerProfile exists for the (user, agency) pair.
     *
     * `null` is a no-op — the previous behavior (deleting *every* owner
     * and agent profile) was destructive once a single user could hold
     * profiles at multiple agencies. Removing a user from a specific
     * agency now requires the explicit profile API (e.g. `removeAgent`).
     */
    public function setAgencyIdAttribute(?int $value): void
    {
        if (! $this->exists) {
            // Pre-save assignments (factory state merges, `new User([...])`,
            // `User::create([...])`) can't create a profile yet — there's
            // no FK target. Stash the value; the `created` model observer
            // below picks it up once the row is persisted.
            UserFactory::stashLegacyAgency($this, $value);

            return;
        }

        if ($value === null) {
            return;
        }

        OwnerProfile::query()->firstOrCreate(
            ['user_id' => $this->id, 'agency_id' => $value],
        );
    }

    /**
     * TCK-278 — Source de vérité unique : `PlatformProfile` actif niveau
     * super_admin.
     *
     * ⚠ ADR-0144 § 3 — c'est l'IDENTITÉ (entrer dans la console, second facteur, jetons, cooptation,
     * impersonation), jamais la vue de toutes les agences. Une exception à la frontière d'agence se juge
     * sur {@see self::agitEnConsole()}. Les appelants sont recensés par
     * `tests/Unit/Architecture/IsSuperAdminRecensementTest.php`.
     */
    public function isSuperAdmin(): bool
    {
        return $this->hasActiveSuperAdminProfile();
    }

    /**
     * ADR-0144 § 1 — la vue plateforme : `super_admin` ET requête de la console (`/api/admin/*`). Dans
     * `/app`, le super-admin est un compte comme un autre ; seule la console voit toutes les agences.
     */
    public function agitEnConsole(): bool
    {
        return ConsoleCourante::estActive() && $this->isSuperAdmin();
    }

    protected static function booted(): void
    {
        // TCK-633 (lot C, tour 2) — la réponse WhatsApp suit le NUMÉRO. Changer de numéro la remet
        // à « jamais répondu » (`null`), quel que soit l'écrivain (`AuthController::updateProfile`,
        // `MeController::update`, `PhoneVerificationController`, …) — sauf si la même écriture
        // donne une réponse pour le nouveau numéro (`PhoneVerificationService::markVerified`
        // reporte celle du second numéro devenu principal).
        static::updating(function (self $user): void {
            if ($user->isDirty('phone') && ! $user->isDirty('phone_whatsapp')) {
                $user->phone_whatsapp = null;
            }

            // TCK-2519 — le slug public suit le NOM, quel que soit l'écrivain : l'ancien reste dans
            // `metadata.previous_public_slugs` et redirige en 301. Un compte sans fiche (`null`)
            // n'en reçoit pas ici — `users:public-slugs` le pose à sa première fiche publique.
            if ($user->public_slug !== null && $user->isDirty(['first_name', 'last_name'])) {
                app(PublicSlugService::class)->appliquer($user);
            }
        });

        // TCK-2926 (ADR-0124 § 4) — la date de la double authentification suit le drapeau, quel que soit
        // l'écrivain (activation, renouvellement, support, effacement) : posée au passage à `true`,
        // effacée au passage à `false`. Une écriture qui pose la date elle-même la garde.
        static::saving(function (self $user): void {
            if ($user->isDirty('two_factor_enabled') && ! $user->isDirty('two_factor_enabled_at')) {
                $user->two_factor_enabled_at = $user->two_factor_enabled ? now() : null;
            }
        });

        // TCK-3328 (P278.06) — les contacts sur place de ses annonces suivent son numéro, quel que soit l'écrivain.
        // `getOriginal()` porte encore l'ancien ici : le modèle ne se synchronise qu'après `updated`.
        static::updated(function (self $user): void {
            if ($user->wasChanged(['phone', 'phone_verified_at'])) {
                app(FormerAccountPhoneContacts::class)->follow($user, $user->getOriginal('phone'));
            }
        });

        // TCK-142 — flush any legacy `agency_id` value stashed before save
        // into a real OwnerProfile row. Covers `User::create(['agency_id' =>
        // X])`, `new User(['agency_id' => X]) + ->save()`, and any other
        // path that bypasses the factory's afterCreating hook.
        static::created(function (self $user): void {
            $agencyId = UserFactory::popLegacyAgency($user);
            if ($agencyId !== null) {
                OwnerProfile::query()->firstOrCreate(
                    ['user_id' => $user->id, 'agency_id' => $agencyId],
                );
            }
        });
    }

    /**
     * Whitelist: `password`, `remember_token`, and 2FA secrets are absent on
     * purpose — they must never reach the activity log. The
     * `dontLogIfAttributesChangedOnly` guard additionally short-circuits
     * activity creation when a save only touched sensitive/mechanical fields.
     */
    public function getActivitylogOptions(): LogOptions
    {
        // TCK-803 (P19.07) — un journal nommé, comme `Auditable` nomme par classe : sans lui, les
        // changements d'identité tombaient dans `default`, mêlés aux écritures sans nom.
        return LogOptions::defaults()
            ->useLogName('User')
            ->logOnly([
                'username', 'email', 'first_name', 'last_name', 'phone',
                'status', 'preferred_language', 'timezone',
                'email_verified_at', 'phone_verified_at',
                'two_factor_enabled',
                'notifications_email_enabled',
                'notifications_push_enabled',
                'notifications_sms_enabled',
                'deletion_requested_at',
            ])
            ->logOnlyDirty()
            ->dontLogIfAttributesChangedOnly([
                'password', 'password_set_at', 'remember_token',
                'two_factor_secret', 'two_factor_recovery_codes',
                'updated_at', 'last_login_at',
                // TCK-2926 (ADR-0124) — la dernière connexion n'entre pas au journal.
                'last_login_device', 'last_login_city',
            ])
            ->dontLogEmptyChanges();
    }

    public function registerMediaCollections(): void
    {
        // ADR-0029 §3 : seuls les avatars sont publics. `photos` (lu par aucune ressource ni aucun
        // écran ; `POST /api/media/upload`, qui y déposait, est retiré par TCK-764) et `documents`
        // restent sur le disque privé.
        $this->addMediaCollection('avatar')->singleFile()->useDisk(config('media-library.public_disk_name'));
        $this->addMediaCollection('avatars')->singleFile()->useDisk(config('media-library.public_disk_name'));
        $this->addMediaCollection('photos');
        $this->addMediaCollection('documents');
    }

    /**
     * TCK-762 (P10.05) — l'URL publique de l'avatar : la miniature carrée (`thumbnail`, 150 px,
     * produite à l'upload), jamais l'original déposé. Une miniature jamais produite rend `null`
     * plutôt qu'une URL en 404 ou que l'original — `getUrl($conversion)` ne vérifie rien.
     * Lit la relation `media` si elle est chargée, comme `getFirstMediaUrl()`.
     */
    public function avatarUrl(): ?string
    {
        $media = $this->getFirstMedia('avatar');

        return $media !== null && $media->hasGeneratedConversion('thumbnail')
            ? $media->getUrl('thumbnail')
            : null;
    }

    public function addedBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'added_by_id');
    }

    /**
     * TCK-142 — direct agency FK is gone. The relation is now expressed
     * through the user's agent profile, which carries the agency FK. Returns
     * the first agency the user is an agent of; legacy callers using
     * `$user->agency` or `$user->agency()->...` keep behaving like a single-
     * agency relation.
     */
    public function agency(): HasOneThrough
    {
        return $this->hasOneThrough(
            Agency::class,
            AgentProfile::class,
            'user_id',
            'id',
            'id',
            'agency_id',
        );
    }

    public function properties(): HasMany
    {
        return $this->hasMany(Property::class);
    }

    public function addresses(): MorphMany
    {
        return $this->morphMany(Address::class, 'addressable');
    }

    public function documents(): MorphMany
    {
        return $this->morphMany(Document::class, 'documentable');
    }

    public function favorites(): HasMany
    {
        return $this->hasMany(Favorite::class);
    }

    public function savedSearches(): HasMany
    {
        return $this->hasMany(SavedSearch::class);
    }

    public function appNotifications(): HasMany
    {
        return $this->hasMany(AppNotification::class);
    }

    public function notificationPreferences(): HasMany
    {
        return $this->hasMany(NotificationPreference::class);
    }

    public function leases(): HasMany
    {
        return $this->hasMany(Lease::class, 'landlord_id');
    }

    /**
     * TCK-492 — les baux où cet utilisateur est le LOCATAIRE.
     *
     * ⚠ À ne pas confondre avec {@see self::leases()}, qui porte le côté
     * BAILLEUR (`landlord_id`) et occupait seul le nom court. L'absence de
     * cette relation est ce qui a permis à `tenant` de rester un rôle déclaré
     * côté front et jamais émis par l'API : rien ne reliait une identité à un
     * bail qu'elle occupe.
     *
     * ⚠⚠ **`leases.tenant_id` ne référence PAS `users`.** La contrainte pointe
     * `customers` (`2026_04_17_160011_create_leases_table.php:15`), et
     * `customers.user_id` est NULLABLE : un dossier locataire existe pour
     * quelqu'un qui n'a pas de compte sur la plateforme. Le saut est donc
     * `User → Customer → Lease`, et un `hasMany(Lease, 'tenant_id')` posé
     * directement sur `User` aurait comparé un identifiant d'utilisateur à un
     * identifiant de client : silencieusement vide dans le cas courant, et
     * FAUX le jour où les deux séquences se croisent.
     *
     * Le lien reste `hasManyThrough` et non `hasMany` sur `customer()` parce
     * qu'un même compte porte un dossier client PAR AGENCE — `customers.user_id`
     * n'est pas unique. {@see self::customer()} est un `hasOne` de commodité,
     * pas une contrainte de schéma.
     */
    public function tenantLeases(): HasManyThrough
    {
        return $this->hasManyThrough(
            Lease::class,
            Customer::class,
            'user_id',   // customers.user_id  → users.id
            'tenant_id', // leases.tenant_id   → customers.id
            'id',
            'id',
        );
    }

    public function writtenReviews(): HasMany
    {
        return $this->hasMany(Review::class, 'author_id');
    }

    public function payouts(): HasMany
    {
        return $this->hasMany(Payout::class, 'landlord_id');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class, 'created_by_id');
    }

    public function customers(): HasMany
    {
        return $this->hasMany(Customer::class, 'added_by_id');
    }

    public function customerRelationships(): HasMany
    {
        return $this->hasMany(UserCustomerRelationship::class);
    }

    public function relatedCustomers(): BelongsToMany
    {
        return $this->belongsToMany(Customer::class, 'user_customer_relationships');
    }

    public function receivedReviews(): MorphMany
    {
        return $this->morphMany(Review::class, 'reviewable');
    }

    public function conversations(): BelongsToMany
    {
        return $this->belongsToMany(Conversation::class, 'conversation_participants')
            ->using(ConversationParticipant::class)
            ->withPivot(['role', 'last_read_at', 'is_muted', 'joined_at', 'left_at'])
            ->withTimestamps();
    }

    /**
     * TCK-108 — role delegations where this user is the beneficiary.
     */
    public function roleDelegations(): HasMany
    {
        return $this->hasMany(RoleDelegation::class);
    }

    /**
     * TCK-080 — pending RGPD deletion request (at most one per user, enforced
     * by the UNIQUE on `account_deletion_requests.user_id`).
     */
    public function deletionRequest(): HasOne
    {
        return $this->hasOne(AccountDeletionRequest::class);
    }

    public function hasPendingDeletionRequest(): bool
    {
        return $this->deletion_requested_at !== null;
    }

    /**
     * TCK-589 — un compte `blocked` ou `deleted` (ou supprimé en douceur) n'ouvre
     * aucune session, par aucun chemin : lu à l'émission du jeton
     * ({@see SessionTokenIssuer}) ET à chaque requête ({@see AccessTokenGate}).
     * `inactive` n'est pas un refus : c'est un compte qui n'a pas encore servi.
     */
    public function canOpenSession(): bool
    {
        return ! $this->trashed()
            && ! in_array($this->status, self::STATUTS_SANS_SESSION, true);
    }

    /** @var list<UserStatus> */
    private const STATUTS_SANS_SESSION = [UserStatus::Blocked, UserStatus::Deleted];

    /** TCK-3719 — la même règle en SQL ; la portée de `SoftDeletes` écarte déjà les comptes supprimés. */
    public function scopeQuiPeutOuvrirUneSession(Builder $query): void
    {
        $query->whereNotIn($query->qualifyColumn('status'), self::STATUTS_SANS_SESSION);
    }

    /**
     * Override to dispatch our localized ResetPasswordNotification
     * (TCK-022) instead of the Laravel built-in.
     */
    public function sendPasswordResetNotification($token): void
    {
        $this->notify(new ResetPasswordNotification($token));
    }

    /**
     * Locale preference consumed by Laravel's notification pipeline
     * (queued mail/notifications render in the recipient's language
     * without the sender having to call `->locale()` manually).
     */
    public function preferredLocale(): ?string
    {
        return $this->preferred_language ?: null;
    }

    /**
     * Override to dispatch our localized RegistrationConfirmationNotification
     * (TCK-022) instead of the Laravel built-in VerifyEmail notification.
     */
    public function sendEmailVerificationNotification(): void
    {
        $this->notify(new RegistrationConfirmationNotification);
    }
}
