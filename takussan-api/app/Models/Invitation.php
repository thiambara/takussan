<?php

namespace App\Models;

use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Services\Admin\TempsDeMaintenance;
use App\Services\Agency\PresenceDansLAgence;
use App\Services\Invitation\AgentInvitationService;
use App\Services\Invitation\InvitationService;
use App\Support\CanonicalPhone;
use App\Support\CaseInsensitive;
use Carbon\CarbonInterface;
use Database\Factories\InvitationFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;
use Spatie\QueryBuilder\AllowedFilter;

/**
 * TCK-249 — Pattern d'invitation unifié partagé par tous les parcours
 * d'onboarding par invitation.
 *
 * Un Invitation porte :
 *  - un token URL-safe unique signé (généré par {@see InvitationService})
 *  - un destinataire (`email`, `invited_user_id` éventuellement résolu)
 *  - un profil cible polymorphe (`invitable_*`) pré-créé en `draft`
 *  - le profil polymorphe à activer à l'acceptation, scopé sur `agency_id`
 *    (et non plus un rôle spatie : le package est désinstallé, cf. ADR-0002)
 *  - un état (`InvitationStatus`) et une expiration glissante (defaut +7j)
 *
 * Toute la logique métier (envoi, acceptation, expiration, rappel, révocation)
 * vit dans {@see InvitationService} — ce modèle
 * reste un simple porteur de données + scopes de lookup.
 */
class Invitation extends AbstractModel
{
    /** @use HasFactory<InvitationFactory> */
    use HasFactory, LogsActivity;

    protected $fillable = [
        'token',
        'email',
        // TCK-589 — destinataire par numéro (E.164) quand l'e-mail manque.
        'phone',
        'invited_user_id',
        'invited_by',
        'invitable_type',
        'invitable_id',
        'agency_id',
        'role',
        'status',
        'expires_at',
        'accepted_at',
        'revoked_at',
        'last_reminded_at',
        'metadata',
    ];

    protected $casts = [
        'status' => InvitationStatus::class,
        'expires_at' => 'datetime',
        'accepted_at' => 'datetime',
        'revoked_at' => 'datetime',
        'last_reminded_at' => 'datetime',
        // P179.01 (TCK-2155) — essais du rappel automatique ({@see \App\Services\Invitation\InvitationService::remindPending()}).
        'reminder_attempts' => 'integer',
        'metadata' => 'array',
    ];

    protected $hidden = [
        // The token is the bearer credential for the public accept endpoint
        // — it must never leak through generic resource responses. Callers
        // that legitimately need it (the email mailable, the listing for
        // the inviter's own invitations) reach for it explicitly.
        'token',
    ];

    /**
     * Normalise email writes (lowercase + trim) so dedup / lookup is
     * case-insensitive end-to-end. Mirrors the User model contract so the
     * `(invited_user_id ↔ invitations.email)` link is always exact.
     */
    public function setEmailAttribute(?string $value): void
    {
        $this->attributes['email'] = $value !== null
            ? CaseInsensitive::fold(trim($value))
            : null;
    }

    protected static array $requestFilterable = ['status', 'agency_id', 'role', 'email', 'invited_by'];

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['invited_by' => TypedExactFilter::IDENTIFIANT];

    protected static array $requestSortable = ['id', 'created_at', 'expires_at', 'status'];

    /**
     * TCK-2665 — `filter[customer_id]=42` (ou `42,43`) : les invitations NÉES d'une fiche client
     * (`POST /api/customers/{customer}/invite`, cible `Customer`). Une valeur qui n'est pas un
     * identifiant ne rend aucune ligne (ADR-0075 § 2 : un client qui a mal formé un filtre ne reçoit
     * pas toute la liste).
     *
     * @return array<int, AllowedFilter>
     */
    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::callback('customer_id', function (Builder $query, mixed $value): void {
                $ids = array_map(static fn ($id) => is_string($id) || is_int($id) ? trim((string) $id) : '', (array) $value);
                if ($ids === [] || in_array(false, array_map(static fn (string $id) => ctype_digit($id), $ids), true)) {
                    $query->whereRaw('1 = 0');

                    return;
                }
                $query->where($query->qualifyColumn('invitable_type'), (new Customer)->getMorphClass())
                    ->whereIn($query->qualifyColumn('invitable_id'), array_map('intval', $ids));
            }),
            // Vérification de TCK-2668 (D6) — `filter[expired]=1` (ou `0`) : « expirée » au sens de
            // `InvitationResource::isExpired()` et de la purge (`ExpiredInvitationPurge`), pas au sens
            // de la seule colonne `status`. L'écran Équipe filtrait `status=expired` et annonçait donc
            // moins que « Tout effacer » n'efface : les `sent` à l'échéance passée, que le balayage
            // horaire n'a pas encore marquées, partaient aussi — depuis la liste « En cours ». Une
            // valeur illisible ne rend aucune ligne (ADR-0075 § 2).
            AllowedFilter::callback('expired', function (Builder $query, mixed $value): void {
                $oui = in_array($value, [true, 1, '1', 'true'], true);
                $non = in_array($value, [false, 0, '0', 'false'], true);
                if (! $oui && ! $non) {
                    $query->whereRaw('1 = 0');

                    return;
                }
                // Le contraire s'écrit en clair : `NOT (…)` rendrait NULL — donc écarterait — une
                // invitation `sent` sans échéance.
                $oui
                    ? $query->where(fn (Builder $q) => static::expiree($q))
                    : $query->where($query->qualifyColumn('status'), '!=', InvitationStatus::Expired->value)
                        ->where(fn (Builder $q) => $q
                            ->where($q->qualifyColumn('status'), '!=', InvitationStatus::Sent->value)
                            ->orWhereNull($q->qualifyColumn('expires_at'))
                            ->orWhere(fn (Builder $a) => app(TempsDeMaintenance::class)->whereAVenir($a, $a->qualifyColumn('expires_at'))));
            }),
        ];
    }

    /**
     * « Expirée » : marquée `expired` par le balayage horaire, ou encore `sent` mais dont `expires_at`
     * est passé ({@see self::terme()}). UNE écriture pour la purge des expirées et `filter[expired]` : le nombre que l'écran
     * annonce est ce que la purge efface.
     */
    public static function expiree(Builder $query): void
    {
        $query->where($query->qualifyColumn('status'), InvitationStatus::Expired->value)
            ->orWhere(fn (Builder $sent) => $sent->expired());
    }

    /**
     * TCK-3524 (P294.06, ADR-0147) — l'instant où l'invitation cesse de servir : `expires_at`, repoussé du temps d'une
     * fenêtre de maintenance où il est tombé. Calculé, jamais écrit : l'envoi se relit `expires_at` − TTL. En requête :
     * {@see self::scopePending()} et {@see self::scopeExpired()}.
     */
    public function terme(): ?CarbonInterface
    {
        if ($this->expires_at === null || $this->status !== InvitationStatus::Sent) {
            return $this->expires_at;
        }

        return app(TempsDeMaintenance::class)->echeanceRendue($this->expires_at);
    }

    protected static array $requestLoadable = ['inviter', 'invitedUser', 'agency', 'invitable'];

    protected static array $requestSearchFields = ['email'];

    protected static array $queryFields = [
        'id', 'email', 'phone', 'invited_user_id', 'invited_by',
        'invitable_type', 'invitable_id', 'agency_id', 'role',
        'status', 'expires_at', 'accepted_at', 'revoked_at',
        'last_reminded_at', 'created_at', 'updated_at',
    ];

    /**
     * Pending = not yet accepted, revoked or expired *and* still within the
     * `expires_at` window. Used by dedup checks and by the reminder cron.
     */
    public function scopePending(Builder $query): Builder
    {
        $query->where($query->qualifyColumn('status'), InvitationStatus::Sent->value);

        return app(TempsDeMaintenance::class)->whereAVenir($query, $query->qualifyColumn('expires_at'));
    }

    /**
     * P237.01 (TCK-2371) — l'identifiant de la dernière invitation `sent` d'un profil, en
     * sous-requête corrélée à la table du profil : les carnets des bailleurs et des prestataires le
     * rendent en `pending_invitation_id`, et le front relance ou révoque par lui. L'appelant y ajoute
     * la contrainte d'agence. `sent` seulement, comme la recherche qu'il remplace : une invitation
     * échue que le cron n'a pas encore passée à `expired` se relance (`InvitationService::resend`).
     */
    public static function idEnvoyeePour(Model $profile): Builder
    {
        return static::query()
            ->select('invitations.id')
            ->where('invitations.invitable_type', $profile->getMorphClass())
            ->whereColumn('invitations.invitable_id', $profile->getQualifiedKeyName())
            ->where('invitations.status', InvitationStatus::Sent->value)
            ->orderByDesc('invitations.created_at')
            ->orderByDesc('invitations.id')
            ->limit(1);
    }

    /**
     * Stale `sent` invitations whose `expires_at` is in the past. Drives
     * the `invitations:expire` cron.
     */
    public function scopeExpired(Builder $query): Builder
    {
        $query->where($query->qualifyColumn('status'), InvitationStatus::Sent->value);

        return app(TempsDeMaintenance::class)->whereEchue($query, $query->qualifyColumn('expires_at'));
    }

    /**
     * TCK-1723 (P155.03) — le nom de l'invité dans ce que lit l'invitant : son adresse, sinon son
     * numéro. Une invitation partie par numéro seul (`email` nul, TCK-589) rendait « Votre invitation
     * à  a expiré ». Même repli que le canal d'envoi (`InvitationService`, `email === null ? phone`).
     */
    public function inviteeContact(): ?string
    {
        return $this->email ?? $this->phone;
    }

    /** TCK-2927 (ADR-0123) — la valeur de `metadata.delivery` d'une invitation partagée par l'invitant. */
    public const DELIVERY_SHARE = 'share';

    /**
     * TCK-2927 (ADR-0123) — l'invitant a reçu le lien pour le partager lui-même : la plateforme n'a rien
     * envoyé, le lien ne prouve donc pas le numéro (l'acceptation exige le code SMS).
     */
    public function estPartagee(): bool
    {
        return data_get($this->metadata, 'delivery') === self::DELIVERY_SHARE;
    }

    /**
     * TCK-3225 (P263.04) — l'émetteur est bloqué : l'invitation est suspendue, ni rappelée, ni relancée, ni acceptée.
     * Rien n'est écrit sur la ligne : elle resert si l'émetteur est rétabli avant l'échéance, et une autre personne de
     * l'agence peut la révoquer.
     *
     * P275.06 (TCK-3339) — une invitation d'ÉQUIPE l'est aussi quand son émetteur, membre du personnel de l'agence, y
     * est suspendu (levée à la réactivation) ou en a été retiré (l'agence la reprend, {@see self::emetteurParti()}).
     * Un émetteur qui n'en a jamais été membre (la plateforme) ne la suspend pas.
     *
     * TCK-3609 (P295.08 ; ADR-0048, amendement du 2026-12-25) — et celle d'une agence suspendue, jusqu'à la levée.
     * P318.08 (TCK-3736, même amendement) — et, sauf une invitation d'équipe, celle d'une agence fermée sans personnel.
     */
    public function estSuspendue(): bool
    {
        return static::query()->whereKey($this->getKey())->suspendue()->exists();
    }

    /** La règle de {@see self::estSuspendue()}, pour le balayage des rappels. */
    public function scopeSuspendue(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->whereHas('inviter', fn (Builder $inviter) => $inviter->where('status', UserStatus::Blocked->value))
            ->orWhereHas('agency', fn (Builder $agence) => $agence->where('agencies.status', AgencyStatus::Suspended))
            ->orWhere(fn (Builder $q) => $q->agenceFermee())
            ->orWhere(fn (Builder $equipe) => $equipe
                ->dEquipe()
                ->where(fn (Builder $membre) => $membre
                    ->whereExists(self::profilDeLEmetteur(AgentProfile::class)->withTrashed())
                    ->orWhereExists(self::profilDeLEmetteur(AgencyAdminProfile::class)->withTrashed()))
                ->whereNotExists(self::profilDeLEmetteur(AgentProfile::class)->active())
                ->whereNotExists(self::profilDeLEmetteur(AgencyAdminProfile::class)->active())));
    }

    /**
     * TCK-3736 — l'agence est fermée et n'a plus de personnel ({@see PresenceDansLAgence}) : un bailleur n'y trouverait
     * personne. L'invitation d'équipe passe, elle rend du personnel à l'agence.
     */
    public function scopeAgenceFermee(Builder $query): Builder
    {
        return $query->whereNot(fn (Builder $q) => $q->dEquipe())
            ->whereHas('agency', fn (Builder $agence) => PresenceDansLAgence::fermeesSansPersonnel($agence));
    }

    /** P275.06 — les invitations au personnel de l'agence : agent ou administrateur. */
    public function scopeDEquipe(Builder $query): Builder
    {
        return $query->whereNotNull($query->qualifyColumn('agency_id'))
            ->whereIn($query->qualifyColumn('role'), AgentInvitationService::ALLOWED_ROLES);
    }

    /** P275.06 — l'émetteur a été retiré de l'agence : il n'y a plus de profil de personnel, même suspendu. */
    public function emetteurParti(): bool
    {
        return $this->estSuspendue() && static::query()->whereKey($this->getKey())->dEquipe()
            ->whereNotExists(self::profilDeLEmetteur(AgentProfile::class))
            ->whereNotExists(self::profilDeLEmetteur(AgencyAdminProfile::class))
            ->where(fn (Builder $membre) => $membre
                ->whereExists(self::profilDeLEmetteur(AgentProfile::class)->withTrashed())
                ->orWhereExists(self::profilDeLEmetteur(AgencyAdminProfile::class)->withTrashed()))
            ->exists();
    }

    /** @param  class-string<AgentProfile|AgencyAdminProfile>  $classe */
    private static function profilDeLEmetteur(string $classe): Builder
    {
        $profil = new $classe;

        return $classe::query()
            ->whereColumn($profil->qualifyColumn('user_id'), 'invitations.invited_by')
            ->whereColumn($profil->qualifyColumn('agency_id'), 'invitations.agency_id');
    }

    /**
     * P271.01 (TCK-3259), P271.04 (TCK-3315) — la fiche client ou le profil invité n'existe plus : l'invitation ne rattache
     * plus à rien, elle vaut révoquée. Une cooptation de super-admin n'a pas de cible : rien ne lui manque.
     */
    public function cibleDisparue(): bool
    {
        return $this->invitable_type !== null && $this->invitable_id !== null && $this->invitable === null;
    }

    /**
     * P208.02, P339.02 (TCK-4009) — le profil visé n'est ni un brouillon ni actif : personne n'entre par lui tant qu'il n'est
     * pas rétabli. Une fiche client n'est pas un profil : son statut est celui du CRM.
     */
    public function profilFerme(): bool
    {
        $cible = $this->invitable;
        if ($cible === null || $cible instanceof Customer || ! array_key_exists('status', $cible->getAttributes())) {
            return false;
        }

        return ! in_array($cible->status instanceof \BackedEnum ? $cible->status->value : $cible->status, ['draft', 'active'], true);
    }

    /**
     * P339.02 (TCK-4009) — la fiche invitée est déjà liée à un compte qui n'a ni le numéro ni l'adresse de l'invitation : elle
     * n'est plus à prendre. Liée au compte de l'invité, elle s'accepte ({@see InvitationService::lierLaFiche()}).
     */
    public function ficheDUnAutreCompte(): bool
    {
        $fiche = $this->invitable;
        if (! $fiche instanceof Customer || $fiche->user_id === null) {
            return false;
        }
        $compte = $fiche->user;
        $memeAdresse = $this->email !== null && CaseInsensitive::fold(trim((string) $compte?->email)) === CaseInsensitive::fold($this->email);
        $memeNumero = $this->phone !== null && CanonicalPhone::fold((string) $compte?->phone) === CanonicalPhone::fold($this->phone);

        return ! $memeAdresse && ! $memeNumero;
    }

    public function inviter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'invited_by');
    }

    public function invitedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'invited_user_id');
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    /**
     * Polymorphic profile target (OwnerProfile / AgentProfile /
     * ServiceProviderProfile / ...). Nullable: super-admin cooptation
     * has no agency-scoped profile to attach to.
     */
    public function invitable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * Activity log: limited to the lifecycle-significant fields. The
     * actual event labels (`invitation_sent`, `_accepted`, `_revoked`,
     * `_expired`) are written explicitly by the service so each transition
     * lands as a distinct, queryable activity row (vs a single "updated"
     * blob).
     */
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['status', 'expires_at', 'accepted_at', 'revoked_at', 'last_reminded_at'])
            ->logOnlyDirty()
            ->dontLogIfAttributesChangedOnly(['updated_at'])
            ->dontLogEmptyChanges();
    }
}
