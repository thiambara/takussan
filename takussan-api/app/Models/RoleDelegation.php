<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Concerns\HasProfiles;
use App\Models\Enums\RoleDelegationStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Services\Membership\MembershipCapabilityResolver;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Collection;

class RoleDelegation extends AbstractModel
{
    use Auditable, HasFactory;

    /**
     * TCK-591 (ADR-0035) — le rôle d'une ABSENCE : il n'est dans aucun catalogue
     * (`AgencyRoleBaseType::tryFrom()` → null), si bien que le résolveur ne prête rien au
     * remplaçant et que le prédicat « personnel de l'agence » ne le compte pas.
     */
    public const ABSENCE_ROLE = 'absence_cover';

    /**
     * De qui une délégation peut venir : un agent ou un admin de l'agence (ADR-0031, amendement du
     * 2026-12-23, point 1). Lu par la mise en vigueur ({@see self::scopeAuteurEnPoste()}) et par la
     * création ({@see self::peutVenirDe()}).
     */
    private const PROFILS_DE_L_AUTEUR = [AgentProfile::class, AgencyAdminProfile::class];

    protected $fillable = [
        'user_id',
        'delegator_id',
        'agency_id',
        'role',
        'starts_at',
        'ends_at',
        'status',
        'reason',
        'user_native_roles_snapshot',
        'activated_at',
        'expired_at',
        'revoked_at',
        'revoked_by',
        'replaces_user_id',
        // TCK-2666 (ADR-0035, amendement du 2026-11-10) — la délégation liée nomme l'absence qu'elle couvre.
        'covers_absence_id',
    ];

    protected $casts = [
        'status' => RoleDelegationStatus::class,
        'starts_at' => 'datetime',
        'ends_at' => 'datetime',
        'activated_at' => 'datetime',
        'expired_at' => 'datetime',
        'revoked_at' => 'datetime',
        'user_native_roles_snapshot' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function delegator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'delegator_id');
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    /** TCK-591 (ADR-0035) — l'absent qu'une ligne d'absence nomme ; null pour une délégation de rôle. */
    public function replaces(): BelongsTo
    {
        return $this->belongsTo(User::class, 'replaces_user_id');
    }

    public function isAbsence(): bool
    {
        return $this->replaces_user_id !== null;
    }

    /** TCK-591 (ADR-0035) — les absences seules. */
    public function scopeAbsences(Builder $query): Builder
    {
        return $query->whereNotNull('replaces_user_id');
    }

    /** TCK-591 (ADR-0035) — les délégations de rôle seules, absences exclues. */
    public function scopeRoleDelegations(Builder $query): Builder
    {
        return $query->whereNull('replaces_user_id');
    }

    /**
     * TCK-2666 (ADR-0035, amendement du 2026-11-10) — l'absence qu'une délégation liée couvre ;
     * null pour une délégation ordinaire et pour une absence.
     */
    public function coversAbsence(): BelongsTo
    {
        return $this->belongsTo(self::class, 'covers_absence_id');
    }

    /**
     * TCK-2666 — la DERNIÈRE délégation liée d'une absence, en cours ou close : une absence porte au
     * plus une délégation en cours, et celles qu'un changement de remplaçant a révoquées gardent
     * leur lien.
     */
    public function coverDelegation(): HasOne
    {
        return $this->hasOne(self::class, 'covers_absence_id')->latestOfMany();
    }

    /** TCK-2666 — en cours : planifiée ou active, le cycle de vie que l'absence propage. */
    public function isLive(): bool
    {
        return in_array($this->status, [RoleDelegationStatus::Scheduled, RoleDelegationStatus::Active], true);
    }

    public function revokedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'revoked_by');
    }

    /**
     * LA fenêtre d'activité d'une délégation — **source unique** depuis TCK-456.
     *
     * Elle était définie trois fois : ici, dans
     * {@see HasProfiles::hasActiveAgencyDelegation()} et
     * dans {@see MembershipCapabilityResolver::delegationAllows()}.
     * Rien ne les liait, et ce scope divergeait des deux autres **sur les trois
     * axes à la fois** : il exigeait `starts_at` échu, incluait la borne
     * (`ends_at >= now()`) et rejetait `ends_at IS NULL` quand les deux autres
     * l'acceptaient. Les deux autres l'appellent désormais.
     *
     * **C'est la définition PERMISSIVE qui a gagné** — celle qui autorisait
     * déjà —, et c'est ce qui rend la convergence neutre pour l'autorisation :
     * aucun droit ne s'ouvre ni ne se ferme. Adopter l'ancienne clause d'ici
     * aurait RETIRÉ des droits en silence. *Une convergence qui change qui peut
     * faire quoi n'est pas une convergence, c'est une décision d'autorisation
     * déguisée en refactorisation.*
     *
     * ⚠ **La clause `starts_at` est délibérément ABANDONNÉE.** Une délégation
     * qui n'a pas commencé porte le statut `Scheduled` — jamais `Active` :
     * `RoleDelegationService::create()` en répond, et
     * `RoleDelegationActivityWindowTest` le garde. Rattraper ici une ligne
     * `Active` à `starts_at` futur masquerait ce défaut au lieu de l'attraper.
     *
     * ⚠ La branche `ends_at IS NULL` est **morte tant que la colonne est NOT
     * NULL** (elle l'est depuis la migration de création). Elle est conservée
     * parce qu'elle est la sémantique des deux appelants historiques ; un cas
     * de `RoleDelegationActivityWindowTest` rougit le jour où la colonne
     * devient nullable, pour qu'on ajoute la borne au lieu de la découvrir.
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('status', RoleDelegationStatus::Active)
            ->where(function (Builder $q) {
                $q->whereNull('ends_at')
                    ->orWhere('ends_at', '>', now());
            });
    }

    /**
     * TCK-2202 (P218.01 ; ADR-0031, amendement du 2026-10-24, § A) — une délégation EN VIGUEUR :
     * active ({@see self::scopeActive()}) **et** dont le délégué détient, dans l'agence de la
     * délégation, un profil d'agence actif (`AgentProfile`, `AgencyAdminProfile` ou `OwnerProfile`,
     * selon le `scopeActive` de chacun). Un délégué suspendu ou bloqué n'en tire rien ; réactivé,
     * il la retrouve sans geste de plus.
     *
     * P275.04 (TCK-3335 ; ADR-0031, amendement du 2026-12-23, § 1) — elle tient aussi à son auteur
     * ({@see self::scopeAuteurEnPoste()}). Une ABSENCE, non : elle n'accorde rien et vaut pour
     * l'agence, que celui qui l'a déclarée y soit encore ou non (ADR-0035).
     *
     * La règle s'écrit ICI, une fois : tout site qui confère un droit à partir d'une délégation la
     * lit. `active()` reste la règle du cycle de vie (liste, activation, expiration, révocation).
     */
    public function scopeEnVigueur(Builder $query): Builder
    {
        return $query->active()
            ->where(fn (Builder $q) => $this->aUnProfilActif($q, 'user_id', [AgentProfile::class, AgencyAdminProfile::class, OwnerProfile::class]))
            ->where(fn (Builder $q) => $q
                ->whereNotNull($q->qualifyColumn('replaces_user_id'))
                ->orWhere(fn (Builder $auteur) => $auteur->auteurEnPoste()));
    }

    /**
     * L'auteur de la délégation est encore personnel de l'agence, par un profil d'agent ou d'admin
     * ACTIF, l'administrateur principal comme les autres. Jamais par une délégation : elles ne se
     * transmettent pas (TCK-395).
     */
    public function scopeAuteurEnPoste(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $this->aUnProfilActif($q, 'delegator_id', self::PROFILS_DE_L_AUTEUR));
    }

    /**
     * TCK-3645 (P311.06) — {@see self::scopeAuteurEnPoste()} jugé AVANT que la ligne existe : une
     * délégation de cet auteur, dans cette agence, vaudrait-elle quelque chose ?
     */
    public static function peutVenirDe(User $auteur, int $agencyId): bool
    {
        return collect(self::PROFILS_DE_L_AUTEUR)->contains(fn (string $classe): bool => $classe::query()->active()
            ->where('user_id', $auteur->id)
            ->where('agency_id', $agencyId)
            ->exists());
    }

    /** P275.03 — l'auteur a encore un profil d'agent ou d'admin dans l'agence, suspendu ou non. */
    public function auteurEstEncoreMembre(): bool
    {
        return $this->profilsDeLAuteur()->isNotEmpty();
    }

    /**
     * P275.03 (TCK-3337 ; ADR-0035, amendement du 2026-12-23) — la délégation court, mais son auteur est
     * suspendu : elle est sans effet, et reprend à sa réactivation.
     */
    public function estSansEffetParSuspension(): bool
    {
        $statuts = $this->isLive() && ! $this->isAbsence()
            ? $this->profilsDeLAuteur()->map(fn (AgentProfile|AgencyAdminProfile $profil) => $profil->status?->value)
            : collect();

        return $statuts->contains('suspended') && ! $statuts->contains('active');
    }

    /** @return Collection<int, AgentProfile|AgencyAdminProfile> */
    private function profilsDeLAuteur(): Collection
    {
        return collect($this->delegator?->agentProfiles)
            ->concat($this->delegator?->agencyAdminProfiles ?? [])
            ->where('agency_id', $this->agency_id)
            ->values();
    }

    /** @param  list<class-string<AgentProfile|AgencyAdminProfile|OwnerProfile>>  $classes */
    private function aUnProfilActif(Builder $query, string $colonne, array $classes): void
    {
        foreach ($classes as $classe) {
            $query->orWhereExists($classe::query()->active()
                ->whereColumn((new $classe)->qualifyColumn('user_id'), $this->qualifyColumn($colonne))
                ->whereColumn((new $classe)->qualifyColumn('agency_id'), $this->qualifyColumn('agency_id')));
        }
    }

    public function scopeScheduled(Builder $query): Builder
    {
        return $query->where('status', RoleDelegationStatus::Scheduled);
    }

    public function scopeReadyToActivate(Builder $query): Builder
    {
        return $query->where('status', RoleDelegationStatus::Scheduled)
            ->where(function (Builder $q) {
                $q->whereNull('starts_at')
                    ->orWhere('starts_at', '<=', now());
            });
    }

    public function scopeReadyToExpire(Builder $query): Builder
    {
        return $query->where('status', RoleDelegationStatus::Active)
            ->where('ends_at', '<=', now());
    }

    public function scopeForAgency(Builder $query, int $agencyId): Builder
    {
        return $query->where('agency_id', $agencyId);
    }

    public function markActive(): void
    {
        $this->update([
            'status' => RoleDelegationStatus::Active,
            'activated_at' => now(),
        ]);
    }

    public function markExpired(): void
    {
        $this->update([
            'status' => RoleDelegationStatus::Expired,
            'expired_at' => now(),
        ]);
    }

    public function markRevoked(User $by): void
    {
        $this->update([
            'status' => RoleDelegationStatus::Revoked,
            'revoked_at' => now(),
            'revoked_by' => $by->id,
        ]);
    }
}
