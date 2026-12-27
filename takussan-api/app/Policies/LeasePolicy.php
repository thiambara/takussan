<?php

namespace App\Policies;

use App\Models\Document;
use App\Models\Enums\Capability;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\LeaseSignature;
use App\Models\Property;
use App\Models\User;
use App\Services\Lease\GestesDuBail;
use App\Services\Lease\LandlordSignatory;
use App\Services\Lease\LeaseSignatureService;
use App\Services\Lease\PartieDeLaRupture;
use App\Services\Lecture\BauxLisibles;
use App\Services\Property\BailleurDuBien;
use App\Services\Review\ReviewEligibility;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-088 — Authorization for custom lease actions.
 *
 * ⚠ **TCK-306 — le CRUD standard n'est plus « handled inline ».** Ce docblock disait « Standard
 * CRUD remains handled inline in `LeaseController` », et c'était vrai de **quatre** contrôleurs :
 * `LeaseController`, `LeaseChainController`, `LeaseDepositRefundController`, plus
 * `InventoryController::authorizeManageLease()`. `view()` et `update()` ci-dessous les reprennent.
 *
 * « Spatie » a été retiré de cette phrase, pas du sens : la porte existe
 * toujours, mais elle passe par l'enum `Capability` et les Gates dérivées
 * (ADR-0002/0003), plus par `spatie/laravel-permission` qui est désinstallé.
 *
 * The `super_admin` bypass is wired globally via `Gate::before` so it
 * always wins regardless of the rules below.
 */
class LeasePolicy extends BasePolicy
{
    /**
     * TCK-297 — seul `leases.create` existe dans `Capability` parmi les cinq
     * abilities CRUD. `leases.view`, `leases.update` et `leases.delete` n'ont
     * jamais existé : la concaténation les fabriquait, la Gate ne les
     * définissait pas, et elles refusaient tout le monde sauf le super-admin.
     *
     * Le cycle de vie réel d'un bail passe par les abilities explicites plus
     * bas (`refundDeposit`, `renew`, `requestEarlyTermination`, `reviewRent`),
     * chacune adossée à une capacité qui, elle, existe.
     */
    protected function createCapability(): ?Capability
    {
        return Capability::LeasesCreate;
    }

    /**
     * TCK-2643 — ouvrir un bail SUR CE BIEN : la règle de `LeaseService::create()` (TCK-587,
     * TCK-1722), extraite pour que `GET /api/leases/defaults` juge comme la création. `create()`
     * ci-dessus ne voit que la capacité, et refuserait le bailleur que la création admet.
     *
     * Le bailleur du bien (ni bloqué ni parti de son agence, TCK-2753), ou le PERSONNEL de l'agence du bien tenant
     * `leases.create` — la clause « même agence » laissait un autre bailleur de l'agence ouvrir un
     * bail sur le bien d'un autre (ADR-0031). Le super-admin passe aussi par `Gate::before`.
     */
    public function createOn(User $user, Property $property): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        // TCK-1722 (P160.03) — le créateur du bien seulement s'il en est le bailleur : l'agent qui
        // l'a saisi ouvre un bail au titre du personnel, sous `leases.create`.
        if (BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property)
            && ($property->agency_id === null || ! $user->isBlockedOwnerAt((int) $property->agency_id))) {
            return true;
        }

        return $property->agency_id !== null
            && $user->staffAgencyId() === (int) $property->agency_id
            && $user->can(Capability::LeasesCreate->value, $property);
    }

    /**
     * TCK-306 — lire un bail : la règle de {@see BauxLisibles}, que la liste (`Lease::scopeVisibleTo`)
     * applique aussi (TCK-3006, ADR-0138) — bailleur, **locataire**, personnel de l'agence, ou
     * super-admin.
     *
     * ⚠ **Le locataire est ce qui sépare `view` de `update`** ci-dessous : l'ajouter à `update`
     * ouvrirait au locataire le droit de modifier son propre bail.
     */
    public function view(User $user, Model $model): bool
    {
        return $model instanceof Lease && BauxLisibles::peut($user, $model);
    }

    /**
     * TCK-306 — écrire sur un bail : bailleur, périmètre d'agence, ou super-admin.
     *
     * Reprise EXACTE de `LeaseController::authorizeManage()` et de
     * `InventoryController::authorizeManageLease()` — deux copies de la même règle, dans deux
     * contrôleurs, écrites à trois mois d'intervalle. **Pas de clause locataire** : c'est
     * précisément ce qui la distingue de `view()`.
     */
    public function update(User $user, Model $model): bool
    {
        if (! $model instanceof Lease) {
            return false;
        }

        if ($this->bailleurEcrit($user, $model->landlord_id, $model->agency_id, $model)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $model->agency_id, $model->tenant)) {
            return true;
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-2764 — abandonner un brouillon jamais envoyé en signature : la règle de {@see update()}, plus
     * la condition `draft`, pour que la fiche ne monte l'action que sur un brouillon
     * (`abilities.abandon`). Pas de capacité neuve.
     *
     * ⚠ `DELETE /api/leases/{id}` n'autorise PAS par elle, mais par `update`
     * (`AbandonLeaseDraftRequest`) : un bail qui n'est plus un brouillon y rend 422
     * `lease.not_draft_abandon`, jugé sous verrou par `LeaseService::abandonDraft()`, et non 403. Le
     * statut lu ici est celui de l'instance, sans verrou : un indice pour l'écran, jamais une garde.
     */
    public function abandon(User $user, Lease $lease): bool
    {
        return $lease->status === LeaseStatus::Draft && $this->update($user, $lease);
    }

    /**
     * TCK-587 — encaisser un loyer : saisir un versement de loyer (`POST /api/leases/{id}/payments`)
     * ou le marquer payé (`POST /api/lease-payments/{id}/mark-paid`).
     *
     * Le bailleur du bail, toujours ; sinon le personnel de l'agence du bail qui tient
     * `payments.record`. Les deux requêtes jugeaient par `update`, qui n'exigeait aucune capacité :
     * `payments.record` n'avait aucun lecteur.
     */
    public function recordPayment(User $user, Lease $lease): bool
    {
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can(Capability::PaymentsRecord->value, $lease);
        }

        return $user->agitEnConsole();
    }

    /**
     * Refunding a deposit is reserved to the agency-side (landlord, agency
     * member, or admin) AND requires the explicit `leases.refund_deposit`
     * permission. The tenant — even if they have a User account linked to
     * the customer — cannot trigger a refund on their own lease.
     */
    public function refundDeposit(User $user, Lease $lease): bool
    {
        // TCK-278 — Le landlord direct est toujours autorisé sur ses propres
        // baux (cf. requestEarlyTermination), peu importe son agence.
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can('leases.refund_deposit');
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-608 — constater qu'un encaissement en double d'une échéance a été rendu au locataire
     * (« Doublon remboursé »). De l'argent qui sort : le bailleur direct sur son bail, le personnel de
     * l'agence qui détient `payments.refund` (l'administrateur d'agence par défaut, jamais l'agent du
     * rôle système), le super-admin. Jamais le locataire.
     */
    public function refundDuplicate(User $user, Lease $lease): bool
    {
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can(Capability::PaymentsRefund->value, $lease);
        }

        return $user->agitEnConsole();
    }

    /**
     * P345.04 (ADR-0039, amendement du 2026-12-26) — abandonner une échéance de loyer jamais encaissée : le personnel de
     * l'agence du bail qui détient `invoices.write_off`, comme pour une facture. Ni le bailleur ni le locataire.
     */
    public function writeOffPayment(User $user, Lease $lease): bool
    {
        return $this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)
            && $user->can(Capability::InvoicesWriteOff->value, $lease);
    }

    /**
     * P355.02 (ADR-0039, dernier amendement du 2026-12-26) — renoncer à l'indemnité de départ : une créance qui s'efface,
     * comme {@see self::writeOffPayment()}. Ni l'agent, ni le bailleur, ni le locataire.
     */
    public function waiveExitPenalty(User $user, Lease $lease): bool
    {
        return $this->writeOffPayment($user, $lease);
    }

    /**
     * P349.01 (ADR-0158, point 3) — annuler un encaissement saisi à la main par erreur : l'administrateur de l'agence du
     * bail, par la capacité qu'il détient seul par défaut (`payments.refund`). Ni l'agent, ni le bailleur, ni le locataire.
     */
    public function annulPayment(User $user, Lease $lease): bool
    {
        return $this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)
            && $user->can(Capability::PaymentsRefund->value, $lease);
    }

    /**
     * TCK-089 — Renouveler un bail (créer un avenant chaîné).
     * Réservé à l'agency-side : landlord, membre d'agence, ou admin.
     * Requiert la capacité `Capability::LeasesRenew` (`leases.renew`) afin
     * que les profils locataire / client ne puissent pas la déclencher même
     * par accident côté UI. Le `$user->can('leases.renew')` ci-dessous passe
     * par la Gate dérivée de l'enum (ADR-0003), plus par spatie.
     */
    public function renew(User $user, Lease $lease): bool
    {
        // TCK-278 — Le landlord direct est toujours autorisé sur ses propres
        // baux (cf. requestEarlyTermination).
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can('leases.renew');
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-090 — Initiate early termination of a lease.
     *
     * Allowed actors:
     *   - Tenant of this lease (via `tenant.user_id`).
     *   - Agency-side actor (landlord / agency member / admin) holding the
     *     `leases.terminate` permission — covers an agent acting on the
     *     bailleur's behalf.
     *
     * TCK-3780 (P326.06, ADR-0151 § 5) — a signed SALE is undone by the agency staff or the seller only: the buyer
     * asks them, he does not « give notice ».
     *
     * `super_admin` is granted globally via `Gate::before`.
     */
    public function requestEarlyTermination(User $user, Lease $lease): bool
    {
        if ($lease->type !== LeaseType::Sale && $lease->tenant && $lease->tenant->user_id === $user->id) {
            return true;
        }

        // TCK-278 — le landlord direct est toujours autorisé sur ses propres
        // baux (pre-existing : check déplacé avant `can()` puisque la résolution
        // par capacité passe désormais par le profil agence, qui peut être
        // null pour un bailleur particulier sans agency rattachée).
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can('leases.terminate');
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-090 — Cancel a pending early-termination request (within the cancellation window — service-level guard).
     *
     * TCK-3902 (P334.01) — chaque partie n'annule que la rupture qu'elle a demandée ; le personnel de l'agence annule
     * la sienne et celle du bailleur, jamais le congé du locataire. Sans auteur connu : le personnel, ou le bailleur
     * d'un bail sans agence. Hors préavis il n'y a rien à annuler : le droit reste celui de la demande, et c'est le
     * service qui refuse (422).
     */
    public function cancelEarlyTermination(User $user, Lease $lease): bool
    {
        if (! $this->requestEarlyTermination($user, $lease)) {
            return false;
        }
        if (! GestesDuBail::preavisEnCours($lease) || (int) $lease->early_termination_requested_by === (int) $user->id) {
            return true;
        }
        if (PartieDeLaRupture::demandeur($lease) === PartieDeLaRupture::LOCATAIRE) {
            return false;
        }
        if ($lease->agency_id === null) {
            return $this->bailleurEcrit($user, $lease->landlord_id, null, $lease);
        }

        return $this->agitPourLAgence($user, $lease->agency_id, $lease->tenant) && $user->can('leases.terminate');
    }

    /**
     * TCK-090 — Confirm the transition into `terminated`. Restricted to
     * agency-side actors and the daily job (which authenticates as a
     * system user with the permission). Tenants do not get to mark the
     * lease as definitively closed.
     */
    public function confirmEarlyTermination(User $user, Lease $lease): bool
    {
        // TCK-278 — Le landlord direct est toujours autorisé (cf.
        // requestEarlyTermination).
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can('leases.terminate');
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-091 — Annual rent review. Restricted to agency-side actors
     * (landlord, agency members, admin) holding `leases.rent_review`.
     * The tenant cannot self-review their own rent — they receive a
     * notification once the agency-side actor confirms the change.
     */
    public function reviewRent(User $user, Lease $lease): bool
    {
        // TCK-278 — Le landlord direct est toujours autorisé (cf.
        // requestEarlyTermination).
        if ($this->bailleurEcrit($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }

        if ($this->agitPourLAgence($user, $lease->agency_id, $lease->tenant)) {
            return $user->can('leases.rent_review');
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-2642 — joindre un document au bail : la règle de l'envoi
     * (`POST /api/documents`, {@see DocumentPolicy::attachTo()}), locataire compris. La fiche le
     * réservait au personnel par le rôle.
     */
    public function addDocument(User $user, Lease $lease): bool
    {
        return $user->can('attachTo', [Document::class, $lease]);
    }

    /**
     * TCK-2642 — télécharger le contrat (`GET /api/leases/{lease}/contract/pdf`, jugé par `view`) :
     * toute partie qui lit le bail, bailleur et personnel compris. La fiche le refusait à la gestion.
     */
    public function downloadContract(User $user, Lease $lease): bool
    {
        return $this->view($user, $lease);
    }

    /**
     * TCK-2642 — déposer l'avis du bien depuis ce bail : son LOCATAIRE, sur un bail qui ouvre l'avis
     * ({@see ReviewEligibility::LEASE_STATUSES}, la preuve que juge le dépôt), tant qu'il n'a pas déjà
     * noté le bien — avis retiré compris, le refus `review.property_already_reviewed` du dépôt
     * (`ReviewController::storeForProperty`). Un geste de partie : `LeaseResource` l'appelle sur la
     * policy, hors de `Gate::before`, qui l'accorderait au super-admin.
     */
    public function leaveReview(User $user, Lease $lease): bool
    {
        return $this->isTenantOf($user, $lease)
            && in_array($lease->status, ReviewEligibility::LEASE_STATUSES, true)
            && $lease->property !== null
            && ! $lease->property->reviews()->withTrashed()->where('author_id', $user->id)->exists();
    }

    /**
     * TCK-2642 — « donner congé » : le préavis venu du LOCATAIRE ({@see requestEarlyTermination()}
     * juge le droit de le poser ; celle-ci dit qui le pose comme partie). Même lecture hors de
     * `Gate::before` que {@see leaveReview()}. Un acheteur ne donne pas congé (TCK-3780).
     */
    public function giveNotice(User $user, Lease $lease): bool
    {
        return $lease->type !== LeaseType::Sale && $this->isTenantOf($user, $lease);
    }

    private function isTenantOf(User $user, Lease $lease): bool
    {
        return $lease->tenant !== null && $lease->tenant->user_id !== null && (int) $lease->tenant->user_id === (int) $user->id;
    }

    /**
     * TCK-596 §4B (ADR-0042 §1) — lancer la signature d'un bail (figer son contrat) : le
     * gestionnaire du bail, la règle d'`update`.
     */
    public function requestSignature(User $user, Lease $lease): bool
    {
        return $this->update($user, $lease);
    }

    /**
     * TCK-596 §4B (ADR-0042 §4) — signer un bail pour une partie : `tenant` = le locataire DU bail ;
     * `landlord` = {@see LandlordSignatory::allows()} (le bailleur, ou le personnel de l'agence du
     * bail titulaire de `leases.sign` pour son compte — au sens du profil actif, comme `view`, TCK-2810).
     *
     * ⚠ `Gate::before` accorde tout au super-admin avant d'arriver ici : le service revérifie le
     * signataire ({@see LeaseSignatureService::assertSigner()}).
     */
    public function sign(User $user, Lease $lease, string $role): bool
    {
        return match ($role) {
            LeaseSignature::ROLE_TENANT => $lease->tenant !== null && (int) $lease->tenant->user_id === (int) $user->id,
            LeaseSignature::ROLE_LANDLORD => LandlordSignatory::allows($user, $lease),
            default => false,
        };
    }
}
