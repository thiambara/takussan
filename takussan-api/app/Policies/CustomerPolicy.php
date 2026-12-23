<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Crm\CustomerCommercialAttributes;
use App\Services\Lecture\ClientsLisibles;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-306 — reprise EXACTE de `CustomerController::authorizeAccess()`.
 *
 * `CustomerTagController` en portait une copie **au caractère près**, en `private` au lieu de
 * `protected` : deux fichiers, une seule règle, et rien qui garantissait qu'elles restent d'accord.
 *
 * TCK-587 (ADR-0031) — le « périmètre d'agence » était tout membre de l'agence : un bailleur
 * rattaché lisait, modifiait et supprimait **tout le CRM**, téléphones et pièces d'identité compris.
 * Le CRM de l'agence est désormais celui du personnel qui tient `crm.view_all` ; les autres n'ont
 * que les clients qu'ils ont ajoutés. `CustomerController::index` filtre par la même règle.
 */
class CustomerPolicy extends BasePolicy
{
    /**
     * Lire un client : la règle de {@see ClientsLisibles}, que la liste (`Customer::scopeVisibleTo`)
     * applique aussi (TCK-3006, ADR-0138) — l'auteur encore membre de l'agence de la fiche et qui
     * n'en est pas le sujet (TCK-591, TCK-2757), ou le personnel tenant `crm.view_all`.
     */
    public function view(User $user, Model $model): bool
    {
        return $model instanceof Customer && ClientsLisibles::peut($user, $model);
    }

    /**
     * `CustomerController` employait la MÊME règle pour lire et pour écrire — il n'avait pas de
     * `authorizeManage()`. La distinction n'est pas inventée ici : `update` délègue à `view`, ce
     * qui reproduit le comportement au lieu de le durcir en douce.
     */
    public function update(User $user, Model $model): bool
    {
        return $this->view($user, $model);
    }

    /**
     * TCK-587 — supprimer un client : son auteur s'il est PERSONNEL de l'agence, ou le personnel
     * tenant `crm.view_all`. `CustomerController::destroy` autorisait par `view` : tout membre de
     * l'agence, bailleur compris, supprimait un client qu'il n'avait pas ajouté.
     *
     * TCK-3325 (P273.08) — jamais le sujet de la fiche : l'agence y écrit sur lui, et elle ne se lit déjà pas par lui.
     */
    public function delete(User $user, Model $model): bool
    {
        if (! $model instanceof Customer) {
            return false;
        }

        if ($user->agitEnConsole()) {
            return true;
        }

        if ($model->user_id !== null && (int) $model->user_id === $user->id) {
            return false;
        }

        // Un client hors de toute agence n'a que son auteur : aucun rôle ne peut porter de
        // capacité sur lui (même règle que le bien sans agence, `PropertyPolicy::agencyGesture`).
        if ($model->agency_id === null) {
            return $model->added_by_id === $user->id;
        }

        if (! $this->isStaffOf($user, $model->agency_id)) {
            return false;
        }

        return $model->added_by_id === $user->id
            || $user->can(Capability::CrmViewAll->value, $model);
    }

    /**
     * TCK-591 — créer une fiche est un geste du PERSONNEL de l'agence du profil actif (agent, admin
     * d'agence), ou du super-admin. `StoreCustomerRequest::authorize()` rendait `true` : un bailleur,
     * ou un compte sans profil, créait une fiche dans le CRM de l'agence de son profil actif.
     */
    public function create(User $user): bool
    {
        return $user->agitEnConsole() || $user->staffAgencyId() !== null;
    }

    /**
     * TCK-591 §5 — rapprocher un prospect du portefeuille : lire le client ET être du personnel de
     * son agence (les biens privés de l'agence en sortent).
     */
    public function matchProperties(User $user, Customer $customer): bool
    {
        return $this->view($user, $customer) && $this->isStaffOf($user, $customer->agency_id);
    }

    /**
     * P15.01 (TCK-2351) — inviter le client de la fiche à créer son compte : lire la fiche ET être
     * du personnel de son agence. Le compte qui accepte reçoit l'espace du locataire de cette fiche :
     * un bailleur qui l'a ajoutée ne l'ouvre pas, le personnel d'une autre agence non plus.
     */
    public function invite(User $user, Customer $customer): bool
    {
        return $this->view($user, $customer) && $this->isStaffOf($user, $customer->agency_id);
    }

    /**
     * TCK-2578 (ADR-0101 § 2) — lire les comptes rendus de visite recopiés sur la fiche (notes
     * `visit_report`, flux d'activité) : lire la fiche ET être du personnel actif de son agence,
     * comme `PropertyVisitPolicy::report`. Le bailleur qui a ajouté la fiche la lit sans eux.
     */
    public function viewVisitReports(User $user, Customer $customer): bool
    {
        return $user->agitEnConsole()
            || ($this->view($user, $customer)
                && PersonnelDeLAgence::personnelActifDe($user, $customer->agency_id));
    }

    /**
     * TCK-2874 (ADR-0110 § 8) — défaire le passage en Négociation fait par l'acceptation d'une
     * candidature ou d'une offre : le personnel de l'agence de la fiche qui peut la modifier — la
     * borne de « Plus tard » sur l'étape proposée (`DismissSuggestedStageRequest`). Le bailleur qui a
     * ajouté la fiche ne défait pas un geste de l'agence.
     */
    public function undoPipelineStage(User $user, Customer $customer): bool
    {
        return $this->update($user, $customer)
            && CustomerCommercialAttributes::staffReadable($user, [(int) $customer->getKey()]) !== [];
    }

    /**
     * TCK-2591 — les chiffres du pipeline de TOUTE l'agence active (`scope=agency`) : le
     * super-admin, ou le personnel de l'agence de son profil actif qui y tient `crm.view_all` —
     * la capacité qui ouvre déjà le CRM entier de l'agence ({@see ClientsLisibles}, branche 2).
     */
    public function viewAgencyPipeline(User $user): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }
        $agencyId = $user->staffAgencyId();

        return $agencyId !== null
            && $user->canActAt(Capability::CrmViewAll, Agency::query()->find($agencyId));
    }

    /**
     * TCK-955 (ADR-0070 § 5) — le numéro de pièce EN CLAIR : un profil d'admin dans l'agence du
     * client, et lui seul. Pas une capacité : un rôle personnalisé la déléguerait à un agent. Un
     * client sans agence n'a pas d'admin pour lecteur. TCK-3327 : depuis l'espace de cette agence. Le
     * super-admin passe par `Gate::before` (amendement d'ADR-0070 du 2026-10-19).
     */
    public function viewSensitive(User $user, Customer $customer): bool
    {
        return self::dansLEspaceDe($user, $customer->agency_id) && $user->isAgencyAdminAt((int) $customer->agency_id);
    }
}
