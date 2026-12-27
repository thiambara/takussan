<?php

namespace App\Services\Profiles;

use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/**
 * Resolves the composite "<type>:<id>" profile identifier into a concrete
 * profile model. The composite form is necessary because a single numeric
 * id is ambiguous across the five profile tables (e.g. owner #5 ≠ agent #5).
 */
class ActiveProfileResolver
{
    /**
     * Map of public type aliases to concrete profile classes. The aliases
     * are stable wire identifiers — used in headers, cookies and resources.
     *
     * ⚠ **TCK-495 — cette carte est la LISTE DES PROFILS COMMUTABLES, et rien
     * d'autre.** Le courtier en a été retiré le 2026-08-31
     * ({@see docs/adr/0027-le-courtier-sort-de-la-surface-commutable.md}),
     * puis du code et de la base
     * ({@see docs/adr/0030-le-courtier-quitte-le-code-et-la-base.md}). Un
     * profil sélectionnable qui n'ouvre aucun écran coûte plus cher que pas de
     * profil du tout — c'était son cas : zéro route API, zéro page front,
     * aucun chemin qui crée le profil.
     *
     * **Ajouter un alias ici ne suffit pas à ouvrir un espace**, et c'est
     * délibéré : il lui faut d'abord une porte, des capacités déclarées dans
     * `MembershipCapabilityResolver`, et des écrans. La garde
     * `AppSidebar.audience.test.tsx` refuse tout alias de cette carte qui
     * n'ouvre rien de plus que le socle.
     */
    public const TYPE_MAP = [
        'agency_admin' => AgencyAdminProfile::class,
        'owner' => OwnerProfile::class,
        'agent' => AgentProfile::class,
        'service_provider' => ServiceProviderProfile::class,
    ];

    public function aliasFor(Model $profile): string
    {
        $class = $profile::class;
        $alias = array_search($class, self::TYPE_MAP, strict: true);
        if ($alias === false) {
            throw new \InvalidArgumentException("Unknown profile class: {$class}");
        }

        return $alias;
    }

    public function compositeId(Model $profile): string
    {
        return $this->aliasFor($profile).':'.$profile->getKey();
    }

    /**
     * Parse a composite "<type>:<id>" identifier and load the matching
     * profile if it belongs to the user. Returns null on any failure
     * (malformed, unknown type, missing row, soft-deleted, cross-user).
     */
    public function resolve(?string $composite, User $user): ?Model
    {
        $profile = $this->profilDuCompte($composite, $user);

        if ($profile === null) {
            return null;
        }

        // Reject suspended/draft/inactive profiles. A cookie or explicit
        // header pointing to a non-Active profile must not lock the user
        // into that team_id for the request (the middleware will silently
        // skip the cookie path; the controller will return 403).
        return match (true) {
            $profile instanceof OwnerProfile => $profile->status === OwnerProfileStatus::Active ? $profile : null,
            $profile instanceof AgentProfile => $profile->status === AgentProfileStatus::Active ? $profile : null,
            $profile instanceof AgencyAdminProfile => $profile->status === AgencyAdminProfileStatus::Active ? $profile : null,
            $profile instanceof ServiceProviderProfile => $profile->status === ServiceProviderProfileStatus::Active ? $profile : null,
            // Unreachable today: every class of TYPE_MAP has a status enum.
            default => $profile,
        };
    }

    /**
     * TCK-3208 (ADR-0004, amendement du 2026-12-23) — l'identifiant désigne-t-il un profil du compte qui a CESSÉ
     * d'être actif : suspendu, bloqué, inactif, archivé, ou retiré (supprimé en douceur) ? Un identifiant illisible,
     * étranger au compte, ou un brouillon jamais activé (invitation en attente) : non.
     */
    public function aCesseDEtreActif(?string $composite, User $user): bool
    {
        $profile = $this->profilDuCompte($composite, $user, retiresCompris: true);
        if ($profile === null) {
            return false;
        }
        if ($profile->getAttribute('deleted_at') !== null) {
            return true;
        }
        $status = $profile->getAttribute('status');

        return ! in_array($status instanceof \BackedEnum ? $status->value : $status, ['active', 'draft'], true);
    }

    /** Le profil que nomme l'identifiant composite, s'il appartient au compte — quel que soit son statut. */
    private function profilDuCompte(?string $composite, User $user, bool $retiresCompris = false): ?Model
    {
        $parts = explode(':', (string) $composite, 2);
        if (count($parts) !== 2) {
            return null;
        }

        [$alias, $rawId] = $parts;
        $class = self::TYPE_MAP[$alias] ?? null;
        if ($class === null || ! ctype_digit($rawId)) {
            return null;
        }

        $query = $class::query()->whereKey((int) $rawId)->where('user_id', $user->id);
        if ($retiresCompris) {
            $query->withTrashed();
        }

        return $query->first();
    }

    /**
     * TCK-587 (ADR-0031 §3) — un profil commutable est-il ACTIF ?
     *
     * La même règle que la fin de {@see self::resolve()} — qui refuse un profil non actif nommé par
     * en-tête ou cookie —, pour les deux chemins qui choisissent un profil SANS qu'on le nomme :
     * l'auto-bascule de `ResolveActiveProfile` et le repli de `User::getAgencyIdAttribute()`. Ils
     * retenaient un profil quel que soit son statut : un agent suspendu de sa seule agence en gardait
     * le périmètre. Les quatre énumérations de statut nomment leur cas actif `'active'`.
     */
    public static function isActiveProfile(Model $profile): bool
    {
        $status = $profile->getAttribute('status');

        return ($status instanceof \BackedEnum ? $status->value : $status) === 'active';
    }
}
