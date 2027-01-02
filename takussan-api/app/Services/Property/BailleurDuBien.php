<?php

namespace App\Services\Property;

use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Support\MemoDeLecture;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Support\Collection;

/**
 * TCK-1718 (P160.01 à P160.03, porteur 2026-10-22) — l'utilisateur que désigne une colonne de
 * « bailleur » (`properties.user_id`, `leases.landlord_id`) en est-il le bailleur ?
 *
 * `properties.user_id` est le CRÉATEUR du bien : son propriétaire pour un particulier, mais, sur un
 * bien d'agence, aussi bien l'agent qui l'a saisi (`PropertyController::store` y pose l'appelant).
 * Lu tel quel, il faisait passer l'agent créateur par la branche « bailleur » des gestes —
 * rembourser, confirmer, ouvrir un bail, commander une intervention —, avant tout contrôle des
 * capacités que son rôle lui retire. `LeaseService::create` recopie ce créateur en
 * `leases.landlord_id` (P15.06, TCK-997) : la même règle vaut pour le bail.
 *
 * Bailleur : désigné par la colonne, ET la ligne est un bail sans agence, ou il détient un profil
 * propriétaire dans l'agence. Sans condition de statut, délibérément (voie la plus étroite) : le
 * bailleur suspendu reste jugé par `BasePolicy::landlordWrites`, comme avant. Le personnel créateur
 * est jugé par la branche du personnel et ses capacités.
 *
 * TCK-3982 (P342.01 ; ADR-0036, amendement du 2026-12-26) — une personne peut être du personnel ET bailleur de la
 * même agence : son profil ne dit plus à qui est le bien. `held_by_agency`, sur le bien et sur le bail, le dit :
 * gardé par l'agence, il n'a pas de bailleur, quels que soient les profils de son titulaire.
 */
final class BailleurDuBien
{
    /**
     * `$porteur` est le bien ou le bail dont `$designeId` est la colonne : lui seul porte la marque. Obligatoire, pour
     * qu'aucun lecteur de la règle ne l'oublie ; `null` pour un porteur absent, que `$designeId` nul refuse déjà.
     */
    public static function est(?User $user, mixed $designeId, mixed $agencyId, ?object $porteur): bool
    {
        if ($user === null || $designeId === null || (int) $designeId !== (int) $user->id) {
            return false;
        }

        return ($agencyId === null || self::tientUnProfil($user, (int) $agencyId))
            && ($porteur === null || ! self::gardeParLAgence($porteur));
    }

    /**
     * P351 (ADR-0159, point 1) — la personne agit-elle en bailleur, face à l'agence du porteur ? Pas s'il n'y a pas d'agence, ni si
     * elle est aussi de son personnel : elle agit alors pour l'agence.
     */
    public static function faceALAgence(?User $user, Property|Lease|null $porteur, ?int $agencyId = null): bool
    {
        $agencyId ??= $porteur?->agency_id;
        $designeId = $porteur instanceof Lease ? $porteur->landlord_id : $porteur?->user_id;

        return $user !== null && $agencyId !== null
            && self::est($user, $designeId, $agencyId, $porteur)
            && ! app(MembershipCapabilityResolver::class)->isStaffAt($user, (int) $agencyId);
    }

    /**
     * Le bien ou le bail est-il gardé par l'agence ? `$porteur` est un modèle ou une ligne brute. Un modèle chargé sans la
     * colonne la relit : une sélection partielle ne doit pas rendre un bien à qui il n'est pas. Une ligne brute la porte,
     * ou l'accès échoue.
     */
    public static function gardeParLAgence(object $porteur): bool
    {
        if (! $porteur instanceof Property && ! $porteur instanceof Lease) {
            return (bool) $porteur->held_by_agency;
        }
        if (! array_key_exists('held_by_agency', $porteur->getAttributes()) && $porteur->exists) {
            return (bool) $porteur->newQueryWithoutScopes()->whereKey($porteur->getKey())->value('held_by_agency');
        }

        return (bool) $porteur->getAttribute('held_by_agency');
    }

    /**
     * TCK-3982 — la marque de toute une page en une requête. Une liste qui ne demande que quelques colonnes
     * (`fields[properties]=…`) la ferait sinon relire bien par bien par {@see self::gardeParLAgence()}.
     *
     * @param  Collection<int, Property>  $biens
     */
    public static function chargerLaMarque(Collection $biens): void
    {
        $partiels = $biens->filter(fn (Property $b): bool => $b->exists && ! array_key_exists('held_by_agency', $b->getAttributes()));
        if ($partiels->isEmpty()) {
            return;
        }

        $marques = Property::query()->withoutGlobalScopes()->whereKey($partiels->map(fn (Property $b) => $b->getKey())->all())->toBase()->pluck('held_by_agency', 'id');
        $partiels->each(fn (Property $b) => $b->setAttribute('held_by_agency', (bool) ($marques[$b->getKey()] ?? false))
            ->syncOriginalAttribute('held_by_agency'));
    }

    /**
     * L'utilisateur détient-il un profil propriétaire dans l'agence, de TOUT statut ? La moitié
     * « agence » de {@see self::est()}, que lisent aussi les branches « conducteur » des états des
     * lieux (`InventoryPolicy::view`, `DocumentPolicy`). TCK-2655 (vérification adverse) — jugée en
     * mémoire dans une liste amorcée (`MembershipCapabilityResolver::primed()`, sorte `owner_any`),
     * une requête sinon : le coffre de documents la posait une fois par bien, bail et état des lieux.
     */
    public static function tientUnProfil(User $user, int $agencyId): bool
    {
        return MembershipCapabilityResolver::amorce('owner_any', (int) $user->id, $agencyId)
            ?? MemoDeLecture::retenir("profil-de-bailleur:{$user->id}:{$agencyId}", fn (): bool => OwnerProfile::query()
                ->where('user_id', $user->id)
                ->where('agency_id', $agencyId)
                ->exists());
    }

    /**
     * TCK-1928 (P190.01) — la même règle pour une liste : les lignes dont `$colonne` désigne
     * l'utilisateur, ET dont `$colonneAgence` est nulle ou une agence où il détient un profil
     * propriétaire. Lue par les listes des baux, des états des lieux et des réservations, pour
     * qu'une ligne refusée par `view` ne reste pas dans la liste. `$user` peut n'être qu'un
     * identifiant : `PortfolioScope` ne porte que celui du bailleur (TCK-2275).
     *
     * TCK-3982 — la marque se lit à côté de `$colonneAgence`, sur la même table.
     */
    public static function restreindre(Builder $query, User|int $user, string $colonne = 'user_id', string $colonneAgence = 'agency_id'): Builder
    {
        $userId = $user instanceof User ? (int) $user->id : $user;

        return $query->where($colonne, $userId)
            ->where(self::colonneDeLaMarque($colonneAgence), false)
            ->where(fn (Builder $q) => $q->whereNull($colonneAgence)
                ->orWhereIn($colonneAgence, self::agences($userId)));
    }

    /** `held_by_agency`, qualifiée comme la colonne d'agence de la même ligne. */
    private static function colonneDeLaMarque(string $colonneAgence): string
    {
        return preg_replace('/agency_id$/', 'held_by_agency', $colonneAgence);
    }

    /**
     * TCK-3952, TCK-3958 — la même règle pour une ligne qui PORTE un bien (`property` : intervention, visite, séjour,
     * évènement de bail). Le bien se lit corbeille comprise : la portée de la liste juge seule ce cas (ADR-0138).
     */
    public static function restreindreParLeBien(Builder $query, User|int $user): Builder
    {
        return $query->whereHas('property', fn (Builder $p) => self::restreindre(
            $p->withoutGlobalScope(SoftDeletingScope::class), $user,
        ));
    }

    /**
     * TCK-2275 (P232.01 ; ADR-0031, amendement du 2026-10-25) — les agences où l'utilisateur détient
     * un profil propriétaire, de tout statut : la sous-requête de {@see self::restreindre()}, que lit
     * aussi le SQL brut de `PortfolioMetrics`.
     */
    public static function agences(int $userId): Builder
    {
        return OwnerProfile::query()->where('user_id', $userId)->select('agency_id');
    }
}
