<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-590 — qui lit et traite une demande de contact.
 *
 *   · son **destinataire** — le contact principal du bien, l'agent contacté, ou celui à qui elle
 *     a été attribuée ;
 *   · le **personnel de l'agence** de la demande qui détient `crm.view_all` : toute la boîte de
 *     l'agence. Sans elle, un agent ne lit que les siennes ;
 *   · une demande SANS destinataire se lit aussi par qui tient `crm.assign` : il l'attribue
 *     (P273.01, TCK-3319, ADR-0031, amendement du 2026-12-23) ;
 *   · l'attribution exige de lire la demande ET `crm.assign` dans l'agence.
 *
 * `crm.view_all` et `crm.assign` étaient accordées à l'agent et lues nulle part.
 *
 * {@see self::agencyScopeFor()} rend l'agence que l'appelant peut lire en entier : c'est la clause
 * d'`index`, pour que la liste et `view` ne puissent pas diverger.
 */
class PropertyContactLeadPolicy extends BasePolicy
{
    public function view(User $user, Model $model): bool
    {
        if (! $model instanceof PropertyContactLead) {
            return false;
        }

        return $user->agitEnConsole()
            || ($model->recipient_user_id === $user->id && $this->resteDestinataire($user, $model))
            || $this->readsWholeAgency($user, $model->agency_id)
            || ($model->recipient_user_id === null && $this->assignsIn($user, $model->agency_id));
    }

    /**
     * Le destinataire ne lit la demande que s'il appartient ENCORE à son monde : demande sans
     * agence, personnel actif de l'agence de la demande, ou propriétaire du bien visé.
     *
     * Vérification adverse (M7) — « propriétaire » au sens de
     * {@see PrimaryPropertyContact::estProprietaire()} : l'agent parti qui a CRÉÉ le bien n'en est
     * pas le propriétaire, et ne lit plus ni ne convertit les demandes qui le visent.
     *
     * Vérification adverse (M1) — `recipient_user_id` n'est pas réécrit quand un agent quitte
     * l'agence : il gardait sa boîte, lisait nom, téléphone et message, et convertissait la
     * demande en fiche client DE L'AGENCE qu'il avait quittée. AC18b fermait la fuite pour les
     * demandes neuves ; elle restait ouverte sur toutes celles déjà reçues.
     */
    private function resteDestinataire(User $user, PropertyContactLead $lead): bool
    {
        $property = $lead->property_id !== null ? Property::query()->find($lead->property_id) : null;

        return $lead->agency_id === null
            || PersonnelDeLAgence::personnelActifDe($user, $lead->agency_id)
            || ($property !== null && PrimaryPropertyContact::estProprietaire($user, $property));
    }

    /**
     * La même règle, en clause d'`index` : les demandes qui sont adressées à l'appelant ET qu'il
     * peut encore lire.
     */
    public function scopeDestinataire(Builder $query, User $user): void
    {
        // Passe 5 (X1′) — l'agence du profil actif seulement (ADR-0031 §1).
        $agences = PersonnelDeLAgence::agencesOuPersonnelActif($user);
        $bailleurDe = PersonnelDeLAgence::agencesOuBailleur($user);

        $query->where('recipient_user_id', $user->id)
            ->where(fn (Builder $q) => $q->whereNull('agency_id')
                ->orWhereIn('agency_id', $agences)
                ->orWhereHas('property', fn (Builder $p) => $p->where('user_id', $user->id)
                    ->where(fn (Builder $a) => $a->whereNull('agency_id')->orWhereIn('agency_id', $bailleurDe))));
    }

    /**
     * TCK-2847 — la portée de l'index des demandes, tirée de `ContactLeadController::index` pour que la
     * ligne d'activité d'un espace (`ActiviteDesEspaces`) compte ce que la liste rendrait, sans la
     * recopier : les demandes adressées à l'appelant, plus toute la boîte de l'agence qu'il lit en entier
     * ({@see self::agencyScopeFor()}), ou, à défaut, ses demandes sans destinataire s'il les attribue. Le
     * super-admin lit tout.
     */
    public function scopeIndex(Builder $query, User $user): void
    {
        if ($user->agitEnConsole()) {
            return;
        }

        $staffAgencyId = $user->staffAgencyId();
        $query->where(function (Builder $q) use ($user, $staffAgencyId) {
            $q->where(fn (Builder $d) => $this->scopeDestinataire($d, $user));
            if ($this->readsWholeAgency($user, $staffAgencyId)) {
                $q->orWhere('agency_id', $staffAgencyId);
            } elseif ($this->assignsIn($user, $staffAgencyId)) {
                $q->orWhere(fn (Builder $o) => $o->where('agency_id', $staffAgencyId)->whereNull('recipient_user_id'));
            }
        });
    }

    /** Marquer traitée, convertir : qui peut la lire peut la traiter. */
    public function handle(User $user, Model $model): bool
    {
        return $this->view($user, $model);
    }

    public function convert(User $user, Model $model): bool
    {
        return $this->view($user, $model);
    }

    /**
     * TCK-2583 — consigner un geste de contact (appel, WhatsApp, e-mail, SMS) : qui peut lire la
     * demande peut la contacter. Une autre agence : 403.
     */
    public function contact(User $user, Model $model): bool
    {
        return $this->view($user, $model);
    }

    /**
     * TCK-2583 (ADR-0103 § 7) — les délais de réponse par agent : le personnel qui lit toute la
     * boîte de son agence (`crm.view_all`). Un agent sans elle ne voit jamais les délais de ses
     * collègues. Le super-admin passe par `Gate::before` et nomme l'agence.
     */
    public function viewResponseStats(User $user): bool
    {
        return $this->agencyScopeFor($user) !== null;
    }

    /** Attribuer : lire la demande, et tenir `crm.assign` dans son agence. */
    public function assign(User $user, Model $model): bool
    {
        if (! $model instanceof PropertyContactLead || $model->agency_id === null) {
            return $user->agitEnConsole();
        }

        return $user->agitEnConsole()
            || ($this->assignsIn($user, $model->agency_id) && $this->view($user, $model));
    }

    /**
     * L'agence dont l'appelant lit TOUTE la boîte : celle de son profil actif, s'il y est personnel
     * et détient `crm.view_all`. Sinon `null` — il ne lit que les demandes qui lui sont adressées.
     */
    public function agencyScopeFor(User $user): ?int
    {
        // TCK-587 — l'agence du profil actif, s'il y est personnel : `staffAgencyId()`.
        $agencyId = $user->staffAgencyId();

        return $this->readsWholeAgency($user, $agencyId) ? $agencyId : null;
    }

    private function readsWholeAgency(User $user, mixed $agencyId): bool
    {
        return $this->holdsIn($user, Capability::CrmViewAll, $agencyId);
    }

    private function assignsIn(User $user, mixed $agencyId): bool
    {
        return $this->holdsIn($user, Capability::CrmAssign, $agencyId);
    }

    /** Du personnel ACTIF de cette agence, sous son profil actif, qui y tient la capacité. */
    private function holdsIn(User $user, Capability $capability, mixed $agencyId): bool
    {
        if ($agencyId === null || ! PersonnelDeLAgence::personnelActifDe($user, $agencyId)) {
            return false;
        }

        $agency = Agency::query()->find((int) $agencyId);

        return $agency !== null && $user->canActAt($capability, $agency);
    }
}
