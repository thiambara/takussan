<?php

namespace App\Services\Lecture;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Models\UserCustomerRelationship;
use App\Services\Crm\CustomerCommercialAttributes;
use App\Services\Membership\MembershipCapabilityResolver;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3006 (ADR-0138) — qui peut lire une fiche client, pour la liste (`GET /api/customers`, et tout
 * ce qui lit `Customer::scopeVisibleTo` : kanban et compteurs du pipeline, doublons, suggestions de
 * la journée, export) et pour la fiche (`CustomerPolicy::view`, que `update` reprend). Deux faces
 * côte à côte ; `tests/Feature/Lecture/ListeEtFicheParityTest.php` les tient ensemble.
 *
 * Le super-admin lit tout. Sinon :
 *  1. l'auteur de la fiche (`added_by_id`), tant qu'elle est hors agence ou qu'il est encore MEMBRE
 *     actif de son agence (TCK-591, verif-591 M1), et jamais quand il en est le SUJET (TCK-2757 : le
 *     bailleur auteur de la fiche née de sa propre candidature ne lit pas ce que l'agence écrit de
 *     lui) ;
 *  2. le personnel de l'agence de la fiche, celle de son profil actif, qui y tient `crm.view_all`
 *     (TCK-587 : un bailleur rattaché lisait tout le CRM) ;
 *  3. le référent en titre de la fiche ({@see CustomerCommercialAttributes::asReferent()}), personnel de son agence, celle
 *     de son profil actif, et qui n'en est pas le sujet (TCK-3701 ; ADR-0031, amendement du 2026-12-25, point 2). Une
 *     tâche confiée n'ouvre rien.
 */
final class ClientsLisibles
{
    /**
     * @param  Builder<Customer>  $query
     * @return Builder<Customer>
     */
    public static function restreindre(Builder $query, User $user): Builder
    {
        if ($user->agitEnConsole()) {
            return $query;
        }

        $memberAgencyIds = app(MembershipCapabilityResolver::class)->memberAgencyIds($user);
        $staffAgencyId = $user->staffAgencyId();
        $agence = $query->qualifyColumn('agency_id');
        $sujet = $query->qualifyColumn('user_id');

        return $query->where(function (Builder $q) use ($user, $memberAgencyIds, $staffAgencyId, $agence, $sujet) {
            // 1.
            $q->where(fn (Builder $a) => $a->where($q->qualifyColumn('added_by_id'), $user->id)
                ->where(fn (Builder $s) => $s->whereNull($sujet)->orWhere($sujet, '!=', $user->id))
                ->where(fn (Builder $m) => $m->whereNull($agence)->orWhereIn($agence, $memberAgencyIds)));
            // 2. — la capacité jugée sur l'agence du profil actif, qui est celle de la branche.
            if ($staffAgencyId !== null && $user->can(Capability::CrmViewAll->value)) {
                $q->orWhere($agence, $staffAgencyId);
            }
            // 3.
            if ($staffAgencyId !== null) {
                $q->orWhere(fn (Builder $r) => $r->where($agence, $staffAgencyId)
                    ->where(fn (Builder $s) => $s->whereNull($sujet)->orWhere($sujet, '!=', $user->id))
                    ->whereHas('relationships', fn (Builder $l) => CustomerCommercialAttributes::asReferent($l)->where('user_customer_relationships.user_id', $user->id)));
            }
        });
    }

    public static function peut(User $user, Customer $customer): bool
    {
        return $user->agitEnConsole()
            // 1.
            || ((int) $customer->added_by_id === (int) $user->id
                && (int) $customer->user_id !== (int) $user->id
                && ($customer->agency_id === null
                    || app(MembershipCapabilityResolver::class)->isMemberAt($user, (int) $customer->agency_id)))
            // 2.
            || (AgenceDuLecteur::personnel($user, $customer->agency_id)
                && $user->can(Capability::CrmViewAll->value, $customer))
            // 3.
            || (AgenceDuLecteur::personnel($user, $customer->agency_id) && self::estLeReferent($user, $customer));
    }

    /**
     * TCK-3701 — parmi ce personnel de l'agence de la fiche, qui la lit quand il y agit ? Juge des TIERS (la personne à qui
     * l'on confie une tâche) : leur profil actif n'est pas connu ici, l'agence de la fiche en tient lieu.
     *
     * @param  iterable<User>  $personnel
     * @return array<int, bool> par identifiant de compte
     */
    public static function lecteursParmi(Customer $customer, iterable $personnel): array
    {
        $personnel = collect($personnel);
        $agence = $customer->agency_id !== null ? Agency::query()->find($customer->agency_id) : null;

        return $agence === null ? [] : MembershipCapabilityResolver::primed($personnel->pluck('id')->all(), [$agence->id], fn (): array => $personnel
            ->mapWithKeys(fn (User $u): array => [(int) $u->id => app(MembershipCapabilityResolver::class)->isStaffAt($u, (int) $agence->id)
                && ($u->canActAt(Capability::CrmViewAll, $agence)
                    || ((int) $customer->added_by_id === (int) $u->id && (int) $customer->user_id !== (int) $u->id)
                    || self::estLeReferent($u, $customer))])
            ->all());
    }

    /**
     * TCK-3701 — la lecture de cette fiche tient-elle à la branche 3 ? Pour les verdicts gardés par agence : le référent est
     * propre à chaque fiche. Sans requête pour qui tient `crm.view_all`, ou n'est pas du personnel de l'agence.
     */
    public static function dependDuReferent(User $user, Customer $customer): bool
    {
        return AgenceDuLecteur::personnel($user, $customer->agency_id) && ! $user->can(Capability::CrmViewAll->value, $customer);
    }

    public static function estLeReferent(User $user, Customer $customer): bool
    {
        return (int) $customer->user_id !== (int) $user->id
            && ($customer->relationLoaded('referentsEnTitre') ? $customer->referentsEnTitre : $customer->referentsEnTitre()->get(['user_id']))
                ->contains(fn (UserCustomerRelationship $lien): bool => (int) $lien->user_id === (int) $user->id);
    }
}
