<?php

namespace App\Policies;

use App\Models\Enums\Capability;
use App\Models\PayoutMethod;
use App\Models\Property;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * Policy for Spatie Media rows.
 *
 * `super_admin` bypass is already wired globally via Gate::before, so it
 * silently overrides every check here.
 *
 * TCK-3696 (P310.06) — no route deletes a media row any more: `delete` is the ownership
 * rule `sign` delegates to. The owner of the underlying morph target (a user,
 * a property, etc.) owns its media. For targets that expose a
 * `user_id` column we match by that. Users' own avatars match by the
 * target's primary key.
 */
class MediaPolicy extends BasePolicy
{
    /**
     * TCK-297 — `media` n'est même pas un préfixe de `Capability` : les cinq
     * abilities CRUD héritées se résolvaient sur des chaînes inexistantes.
     * Aucune capacité n'est donc déclarée ici, et les abilities réellement
     * utilisées (`view`, `delete`, `viewRaw`, `sign`) portent leur règle en
     * propre — propriété du morph target, périmètre d'agence, et pour
     * `viewRaw` la seule capacité qui existe vraiment :
     * `Capability::PropertiesUpdateAny`.
     */
    public function view(User $user, Model $model): bool
    {
        return true;
    }

    /**
     * TCK-106 — only the owner agency admin or platform admin may retrieve
     * the original (unwatermarked) media file via `?raw=1`.
     *
     * TCK-278 — this used to read `$user->can('properties.update')`. That
     * string is **not** a `Capability` case (only `properties.update_any` and
     * `properties.update_own` exist), so no Gate was ever defined for it — and
     * an undefined ability does not throw, it denies. Every `agency_admin`
     * who was not the agency's `primary_admin_id` silently lost access, while
     * the spatie role `agency_admin` did carry `properties.update` before the
     * cutover. We now go through the resolver with the real capability and the
     * explicit agency, instead of a stringly-typed Gate lookup that no type,
     * no lint and no test could catch.
     */
    public function viewRaw(User $user, Model $model): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        if (! $model instanceof Media) {
            return false;
        }

        $target = $model->model;

        if ($target === null) {
            return false;
        }

        // TCK-587 — l'agence de l'appelant n'est retenue que s'il en est PERSONNEL (ADR-0031) ; les
        // deux branches ci-dessous exigent de toute façon un administrateur.
        $staffAgencyId = $user->staffAgencyId();
        if (isset($target->agency_id) && $staffAgencyId !== null
            && (int) $target->agency_id === $staffAgencyId) {
            $agency = $target->agency ?? null;
            if ($agency !== null && $agency->primary_admin_id === $user->id) {
                return true;
            }

            if ($user->isAgencyAdminAt($staffAgencyId)
                && $user->canActAt(Capability::PropertiesUpdateAny, $agency)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Qui peut recevoir l'URL d'API signée d'un média privé (`PrivateMediaAccess::signedUrl()`) :
     * le propriétaire de la ressource, par les règles de delete(). Née pour la route de signature
     * CDN de TCK-105, retirée par TCK-2463 ; elle garde aujourd'hui le RIB que
     * `PayoutMethodResource` émet (`bank_statement_url`).
     */
    public function sign(User $user, Model $model): bool
    {
        // TCK-2863 — le RIB d'une destination de paiement se lit aussi par qui la vérifie (le
        // personnel d'une agence qui paie le titulaire, `PayoutMethodPolicy::verify`) : c'est la
        // pièce qu'il revoit. Il ne la supprime pas pour autant (`delete` reste au titulaire).
        if ($model instanceof Media && $model->model instanceof PayoutMethod
            && $model->collection_name === PayoutMethod::BANK_STATEMENT_COLLECTION
            && $user->can('verify', $model->model)) {
            return true;
        }

        return $this->delete($user, $model);
    }

    public function delete(User $user, Model $model): bool
    {
        if (! $model instanceof Media) {
            return false;
        }

        $target = $model->model;
        if ($target === null) {
            // Orphan media — only admins (handled by Gate::before) can delete.
            return false;
        }

        // TCK-1496 (P116.06) — le média d'un bien suit la règle d'écriture du bien
        // (`PropertyPolicy::update`) : « être admin de l'agence » laissait l'admin sans
        // `properties.update_any` supprimer la photo d'un bien qu'il ne peut pas modifier, et
        // refusait l'agent qui la porte. `sign` délègue ici, et suit donc la même règle.
        if ($target instanceof Property) {
            return $user->can('update', $target);
        }

        // Direct ownership: media attached to the user itself (e.g. avatar).
        if ($target instanceof User && $target->id === $user->id) {
            return true;
        }

        // Target owns a `user_id` column — own it if it matches.
        if (isset($target->user_id) && (int) $target->user_id === (int) $user->id) {
            return true;
        }

        // Agency scoping: target's agency must match the actor's active-
        // profile agency (via the `$user->agency_id` accessor) and the actor
        // must hold an admin/agency_admin role at that team.
        if (isset($target->agency_id) && $user->agency_id !== null
            && (int) $target->agency_id === (int) $user->agency_id
            && $user->isAgencyAdminAt((int) $user->agency_id)) {
            return true;
        }

        return false;
    }
}
