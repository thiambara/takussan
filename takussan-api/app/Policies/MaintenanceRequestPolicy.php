<?php

namespace App\Policies;

use App\Http\Controllers\Api\MediaController;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\User;
use App\Services\Lecture\InterventionsLisibles;
use App\Services\Maintenance\MaintenanceStateMachine;
use App\Services\Maintenance\OwnerApprovalThreshold;
use App\Services\Maintenance\ProviderEligibility;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Messaging\ConversationAccess;
use App\Services\Property\BailleurDuBien;
use Illuminate\Auth\Access\Response;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-306 — reprise EXACTE des cinq helpers de `MaintenanceRequestController` et de
 * `MaintenanceQuoteController` : `authorizeAccess`, `authorizeManage` (défini deux fois, à
 * l'identique, dans les deux contrôleurs), `authorizeAgentOrOwner` et `authorizeProvider`.
 */
class MaintenanceRequestPolicy extends BasePolicy
{
    /**
     * Lire une demande : la règle de {@see InterventionsLisibles}, que la liste
     * (`MaintenanceRequest::scopeVisibleTo`) applique aussi (TCK-3006, ADR-0138) — super-admin,
     * DEMANDEUR, prestataire assigné (collaboration et profil actifs), ou donneur d'ordre.
     *
     * TCK-592 — un bailleur invité lisait les interventions des AUTRES bailleurs de l'agence (O1), et
     * une collaboration finie ne retirait rien au prestataire.
     */
    public function view(User $user, Model $model): bool
    {
        return $model instanceof MaintenanceRequest && InterventionsLisibles::peut($user, $model);
    }

    /**
     * Administrer une demande : les mêmes, **sans le demandeur**. Un locataire qui signale une
     * panne ne décide pas de sa résolution.
     */
    public function update(User $user, Model $model): bool
    {
        if (! $model instanceof MaintenanceRequest) {
            return false;
        }

        return $user->agitEnConsole()
            || $this->isAssignedProvider($user, $model)
            || $this->principalWrites($user, $model->bienSuivi());
    }

    /**
     * P248.01 (TCK-2374) — ADR-0031, amendement du 2026-10-25 : VERSER au dossier, c'est-à-dire
     * ajouter des photos au signalement (`POST …/photos`, décision TCK-445) et écrire dans le fil de
     * l'intervention ({@see ConversationAccess::allowsWriting()}). Les acteurs
     * de `view`, sauf le demandeur dont le bail du bien a pris fin : il garde la lecture, comme celle
     * de son bail passé, et perd les gestes.
     */
    public function contribute(User $user, MaintenanceRequest $request): bool
    {
        return $user->agitEnConsole()
            || $this->requesterMayAct($user, $request)
            || $this->isAssignedProvider($user, $request)
            || self::isPrincipalFor($user, $request->bienSuivi());
    }

    /**
     * TCK-592 (verif-592 passe 2, N3) — joindre une pièce par le chemin générique `POST /api/media`
     * ({@see MediaController::authorizeAttach()}) : les acteurs
     * d'`update`, jamais sur une demande close ou annulée. `uploadPhotos` et le `PATCH` refusaient
     * l'état terminal ; ce chemin-là déléguait à `update`, qui n'en sait rien et sert ailleurs, et
     * réécrivait les preuves d'une intervention close.
     */
    public function attachMedia(User $user, MaintenanceRequest $request): bool
    {
        return ! app(MaintenanceStateMachine::class)->isTerminal($request->status)
            && $this->update($user, $request);
    }

    /**
     * TCK-592 (P14) — ouvrir une demande quelque part : les mêmes que `store()` (donneur d'ordre d'un
     * bien, ou locataire d'un bail actif), jugés sans bien. Rendu dans `meta.abilities.can_create`
     * de la liste : « Nouvelle demande » n'est plus proposée au prestataire, qui prenait un 403.
     */
    public function openRequests(User $user): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        if ($user->staffAgencyId() !== null) {
            return true;
        }

        return Property::query()->where('user_id', $user->id)->exists()
            // TCK-1436 — la même liste que `store()` (TCK-1001) : un bail en préavis compte.
            || Lease::query()
                ->locationsEnCours()
                ->whereHas('tenant', fn ($q) => $q->where('user_id', $user->id))
                ->exists();
    }

    /**
     * TCK-592 — accepter ou refuser l'intervention : le prestataire assigné, et lui seul.
     */
    public function respondToAssignment(User $user, MaintenanceRequest $request): bool
    {
        return $this->isAssignedProvider($user, $request);
    }

    /**
     * TCK-592 (P10) — confirmer ou contester la réparation, sur une demande `completed` : le
     * DEMANDEUR ou un donneur d'ordre (contrat de données). Jamais le prestataire — il ne clôt pas
     * seul, et ne relance pas lui-même ce qu'il a déclaré fini. La matrice (acteur, cible) porte
     * déjà les trois verdicts ; l'équipe clôt sous `maintenance.close`.
     */
    public function respondToResolution(User $user, MaintenanceRequest $request, MaintenanceStatus $target): bool
    {
        if ($request->status !== MaintenanceStatus::Completed) {
            return false;
        }

        return ($this->requesterMayAct($user, $request) || $this->principalWrites($user, $request->bienSuivi()))
            && $this->transitionTo($user, $request, $target);
    }

    /**
     * TCK-2917 (ADR-0118 § 3) — demander un autre créneau : le DEMANDEUR qui peut encore agir (bail du
     * bien en cours, {@see self::requesterMayAct()}), sur une demande ni terminale ni rendue
     * (`completed` : le passage a eu lieu). La demande ne change jamais `scheduled_at` d'elle-même.
     */
    public function requestReschedule(User $user, MaintenanceRequest $request): bool
    {
        $status = $request->status ?? MaintenanceStatus::Open;

        return $this->requesterMayAct($user, $request)
            && $status !== MaintenanceStatus::Completed
            && ! app(MaintenanceStateMachine::class)->isTerminal($status);
    }

    /**
     * TCK-306 — reprise de `MaintenanceQuoteController::authorizeAgentOrOwner()` : côté
     * DONNEUR D'ORDRE seulement. Ni le demandeur, ni le prestataire assigné — c'est ce côté-là
     * qui accepte ou refuse un devis.
     */
    public function manageQuotes(User $user, MaintenanceRequest $request): bool
    {
        // TCK-592 (verif-592, mineur 9) — ne lisait aucune capacité : un agent dont le rôle n'en
        // porte aucune `maintenance.*` approuvait un devis. Commander le devis, c'est commander
        // l'intervention : la même règle qu'`actAsPrincipal` (`maintenance.assign` pour l'équipe).
        return $this->actAsPrincipal($user, $request);
    }

    /**
     * TCK-592 (P13) — lire le devis (montant, lignes, PDF) : le prestataire assigné et les donneurs
     * d'ordre. Jamais le demandeur qui n'est que demandeur.
     */
    public function viewQuote(User $user, MaintenanceRequest $request): bool
    {
        return $this->actAsProvider($user, $request) || self::isPrincipalFor($user, $request->bienSuivi());
    }

    /**
     * TCK-2897 (ADR-0099, amendement du 2026-11-15) — le rapport de fin d'intervention en PDF : le
     * prestataire ASSIGNÉ (la règle d'`actAsProvider`, que le coffre du prestataire juge en SQL) et le
     * personnel de l'agence du bien. Hors du cercle de la demande — ni lecteur de la demande, ni
     * prestataire ou personnel de l'agence du bien —, 404 : la demande ne se révèle pas. Dans le cercle
     * (le demandeur, le bailleur, un autre prestataire de l'agence), 403. Le super-admin passe par
     * `Gate::before`.
     */
    public function viewCompletionReport(User $user, MaintenanceRequest $request): Response
    {
        if ($this->actAsProvider($user, $request) || self::isTeamPrincipalFor($user, $request->bienSuivi())) {
            return Response::allow();
        }

        $inTheCircle = $this->view($user, $request)
            || app(ProviderEligibility::class)->isAssignable($user, $request->bienSuivi());

        return $inTheCircle ? Response::deny() : Response::denyAsNotFound();
    }

    /**
     * TCK-592 — ADR-0037 : approuver ou refuser le devis. Comme `manageQuotes`, sauf en
     * `awaiting_owner` : le devis dépasse le plafond de travaux du bailleur, et lui SEUL tranche —
     * ni l'équipe de l'agence, ni un autre bailleur de la même agence.
     */
    public function decideQuote(User $user, MaintenanceRequest $request): bool
    {
        if ($request->status === MaintenanceStatus::AwaitingOwner) {
            return $this->decidesAsLandlord($user, $request);
        }

        return $this->manageQuotes($user, $request);
    }

    /**
     * TCK-3712 (P314.07) — reprendre la décision du devis : qui pouvait la prendre. Au-delà du plafond de
     * travaux (ADR-0037), un devis approuvé, ou refusé par le bailleur, est la décision du bailleur : lui
     * seul la reprend. Le statut n'est pas jugé ici : travaux commencés, c'est un 409.
     */
    public function reopenQuote(User $user, MaintenanceRequest $request): bool
    {
        $threshold = app(OwnerApprovalThreshold::class);
        $approved = $request->quote_decision_at !== null && $request->quote_rejection_reason === null;
        $byLandlord = $request->quote_decision_by_id !== null && $threshold->isLandlord($request, (int) $request->quote_decision_by_id);

        return ($approved || $byLandlord) && $threshold->exceeds($request, $request->quote_amount)
            ? $this->decidesAsLandlord($user, $request)
            : $this->manageQuotes($user, $request);
    }

    private function decidesAsLandlord(User $user, MaintenanceRequest $request): bool
    {
        return $user->agitEnConsole()
            || ($request->bienSuivi() !== null
                && BailleurDuBien::est($user, $request->bienSuivi()->user_id, $request->bienSuivi()->agency_id, $request->bienSuivi())
                && $this->landlordWrites($user, $request->bienSuivi()->user_id, $request->bienSuivi()->agency_id));
    }

    /**
     * TCK-2786 — « Relancer le bailleur » : le PERSONNEL actif de l'agence du bien qui gère les
     * interventions (`maintenance.assign`, la capacité du dispatch de la fiche). Jamais le
     * prestataire, le locataire ni le bailleur lui-même — d'où `isTeamPrincipalFor`, et non
     * `actAsPrincipal` ou `isPrincipalFor`, que le bailleur du bien passe. Le statut, la cadence et
     * le bailleur joignable se jugent sous le verrou (`OwnerReminder`, 409) : un intrus reçoit 403
     * avant d'apprendre quoi que ce soit de la demande. Le super-admin passe par `Gate::before`.
     */
    public function remindOwner(User $user, MaintenanceRequest $request): bool
    {
        return self::isTeamPrincipalFor($user, $request->bienSuivi())
            && $user->canActAt(Capability::MaintenanceAssign, $request->bienSuivi()->agency);
    }

    /**
     * TCK-2911 (ADR-0120 § 3) — enregistrer ou retirer un devis concurrent consulté : le PERSONNEL actif
     * de l'agence du bien qui gère les interventions (`maintenance.assign`), la règle de
     * {@see self::remindOwner()}. Jamais le bailleur (il lit la mise en concurrence, il ne la fait
     * pas), le prestataire ni le locataire. Le super-admin passe par `Gate::before`.
     */
    public function manageQuoteAlternatives(User $user, MaintenanceRequest $request): bool
    {
        return self::isTeamPrincipalFor($user, $request->bienSuivi())
            && $user->canActAt(Capability::MaintenanceAssign, $request->bienSuivi()->agency);
    }

    /**
     * P305.05 (TCK-3593) — lire qui l'agence a invité pour cette demande : le personnel actif de l'agence du bien qui
     * gère les interventions, la règle de {@see self::remindOwner()}. Ni le locataire, ni le bailleur, ni un prestataire.
     */
    public function viewInvitedProviders(User $user, MaintenanceRequest $request): bool
    {
        return self::isTeamPrincipalFor($user, $request->bienSuivi())
            && $user->canActAt(Capability::MaintenanceAssign, $request->bienSuivi()->agency);
    }

    /**
     * TCK-2786 — lire le journal de la demande : le personnel actif de l'agence du bien, et le
     * super-admin (`Gate::before`). Ni le bailleur, ni le locataire, ni le prestataire dans ce
     * ticket (TCK-2654 dira ce qu'ils en verraient).
     */
    public function viewJournal(User $user, MaintenanceRequest $request): bool
    {
        return self::isTeamPrincipalFor($user, $request->bienSuivi());
    }

    /**
     * TCK-445 — les champs du DONNEUR D'ORDRE : `assigned_to` et `priority`.
     *
     * `update()` accorde à qui fait AVANCER l'intervention, prestataire assigné compris ; cette
     * ability-ci accorde à qui la COMMANDE. Sans elle, un prestataire assigné pouvait se
     * réassigner sa propre demande et en changer la priorité : `update` ouvrait la porte,
     * `rules()` acceptait les deux champs, ils étaient `$fillable`, et le contrôleur faisait un
     * `fill()->save()` sans restriction. *Une chaîne d'autorisation ne se vérifie pas en lisant
     * la policy — elle se vérifie jusqu'au `save()`.*
     */
    public function actAsPrincipal(User $user, MaintenanceRequest $request): bool
    {
        $property = $request->bienSuivi();
        if (! $this->principalWrites($user, $property)) {
            return false;
        }

        return self::teamMayAssignOn($user, $property);
    }

    /**
     * TCK-592 — poser le créneau (`PATCH {scheduled_at}`) : le donneur d'ordre, et le prestataire qui a ACCEPTÉ. Un
     * prestataire assigné qui n'a pas encore dit oui ne fixe pas de rendez-vous chez le locataire.
     */
    public function setSchedule(User $user, MaintenanceRequest $request): bool
    {
        return $this->actAsPrincipal($user, $request)
            || ($request->accepted_at !== null && $this->actAsProvider($user, $request));
    }

    /**
     * TCK-592 — la branche ÉQUIPE exige `maintenance.assign` : un rôle personnalisé qui la retire
     * retire le geste. Le bailleur du bien commande sur SON bien sans capacité d'agence ; l'agent qui
     * l'a saisi n'en est pas le bailleur (TCK-1720).
     *
     * TCK-2203 (P227.02) — jugée sur le BIEN, pour que la création, où l'intervention n'existe pas
     * encore, lise la même règle que `actAsPrincipal` : elle assignait sur le seul `isPrincipalFor`.
     */
    public static function teamMayAssignOn(User $user, Property $property): bool
    {
        return ! self::isTeamPrincipalFor($user, $property)
            || $user->canActAt(Capability::MaintenanceAssign, $property->agency);
    }

    /**
     * TCK-592 — changer le statut se juge par (acteur, cible), jamais par `update` seul.
     *
     * Ne dit pas si la transition EXISTE (la table de {@see MaintenanceStateMachine} rend 422) : dit
     * si cet utilisateur, dans les rôles qu'il tient sur CETTE demande, a le droit de la demander.
     * La clôture par l'équipe exige `maintenance.close`.
     */
    public function transitionTo(User $user, MaintenanceRequest $request, MaintenanceStatus $target): bool
    {
        $machine = app(MaintenanceStateMachine::class);
        $from = $request->status ?? MaintenanceStatus::Open;

        foreach ($this->actorsOf($user, $request) as $actor) {
            if (! $machine->actorAllows($actor, $from, $target)) {
                continue;
            }

            if ($actor === MaintenanceStateMachine::ACTOR_PRINCIPAL
                && $target === MaintenanceStatus::Closed
                && self::isTeamPrincipalFor($user, $request->bienSuivi())
                && ! $user->canActAt(Capability::MaintenanceClose, $request->bienSuivi()->agency)) {
                continue;
            }

            return true;
        }

        return false;
    }

    /**
     * TCK-592 — les rôles que l'utilisateur tient sur CETTE demande. Jamais exclusifs.
     *
     * @return list<string>
     */
    public function actorsOf(User $user, MaintenanceRequest $request): array
    {
        $actors = [];
        if ($this->isAssignedProvider($user, $request)) {
            $actors[] = MaintenanceStateMachine::ACTOR_PROVIDER;
        }
        if ($this->principalWrites($user, $request->bienSuivi())) {
            $actors[] = MaintenanceStateMachine::ACTOR_PRINCIPAL;
        }
        // P248.01 (TCK-2374) — le demandeur au bail fini n'est plus acteur : la matrice ne lui donne
        // que la confirmation et la contestation, qu'il perd.
        if ($this->requesterMayAct($user, $request)) {
            $actors[] = MaintenanceStateMachine::ACTOR_REQUESTER;
        }

        return $actors;
    }

    /**
     * P233.03 (TCK-2290) — ADR-0031, amendement du 2026-10-25 (D2) : la branche du DEMANDEUR vaut si
     * le bien est sans agence, si le demandeur est membre de l'agence du bien (`isMemberAt`), ou s'il
     * n'y a jamais tenu de profil de personnel, profils supprimés compris
     * ({@see MembershipCapabilityResolver::agencesDuPersonnelParti()}). La règle d'auteur ne vise que
     * le personnel : le locataire et le client demandeurs gardent tout, l'agent actif sans capacité
     * garde sa demande ; l'agent suspendu ou retiré ne la lit, ne la liste ni ne la tranche plus.
     * Écrite dans {@see InterventionsLisibles::estDemandeur()}, à côté de sa forme SQL.
     */
    private function isRequester(User $user, MaintenanceRequest $request): bool
    {
        // TCK-3006 — la branche de lecture, écrite une fois avec sa forme SQL.
        return InterventionsLisibles::estDemandeur($user, $request);
    }

    /**
     * P248.01 (TCK-2374) — ADR-0031, amendement du 2026-10-25 : la branche du demandeur pour
     * AGIR (confirmer, contester, verser photos et messages). Celle de `isRequester`, sauf si le
     * demandeur a été locataire du bien et n'y tient plus de bail en cours, par la liste de `store`
     * (`Lease::scopeLocationsEnCours()` : un préavis compte, un renouvellement aussi). Le
     * demandeur qui n'a jamais été locataire du bien (personnel, bailleur) n'est pas visé.
     */
    private function requesterMayAct(User $user, MaintenanceRequest $request): bool
    {
        return $this->isRequester($user, $request) && ! self::bailDuBienFini($user, (int) $request->property_id);
    }

    /**
     * Vrai si `$user` a été locataire du bien (bail ou fiche supprimés compris) et n'y tient plus de
     * bail en cours au sens de `store`.
     */
    private static function bailDuBienFini(User $user, int $propertyId): bool
    {
        $aEteLocataire = Lease::withTrashed()
            ->where('property_id', $propertyId)
            ->whereIn('tenant_id', Customer::withTrashed()->where('user_id', $user->id)->select('id'))
            ->exists();

        return $aEteLocataire && ! Lease::query()
            ->where('property_id', $propertyId)
            ->locationsEnCours()
            ->whereHas('tenant', fn ($q) => $q->where('user_id', $user->id))
            ->exists();
    }

    /**
     * TCK-1146 (P82.01, ADR-0031 §2) — donneur d'ordre pour ÉCRIRE : `isPrincipalFor`, sauf le
     * bailleur du bien suspendu (`blocked`) dans l'agence du bien, qui garde la lecture (`view`,
     * `viewQuote`) et perd les gestes — modifier, assigner, commander ou trancher un devis, changer
     * le statut. La règle est celle de `BasePolicy::landlordWrites` : s'il est aussi personnel actif
     * de l'agence, il agit en tant que personnel. En `awaiting_owner`, plus personne d'autre que le
     * super-admin ne tranche le devis tant que la suspension dure (validation du porteur, 2026-10-21).
     */
    private function principalWrites(User $user, ?Property $property): bool
    {
        if (! self::isPrincipalFor($user, $property)) {
            return false;
        }

        if ($user->agitEnConsole() || ! BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property)) {
            return true;
        }

        return $this->landlordWrites($user, $property->user_id, $property->agency_id);
    }

    /**
     * TCK-592 — donneur d'ordre AU TITRE DE L'ÉQUIPE d'agence : ni super-admin, ni bailleur du bien.
     * C'est la seule branche que les capacités `maintenance.*` gardent.
     *
     * TCK-1720 (P160.02) — « bailleur du bien » au sens de {@see BailleurDuBien} : l'agent qui a saisi
     * le bien (`user_id` = lui, sans profil propriétaire dans l'agence) est jugé ici, par ses capacités.
     */
    public static function isTeamPrincipalFor(User $user, ?Property $property): bool
    {
        return $property !== null
            && ! $user->agitEnConsole()
            && ! BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property)
            && self::isPrincipalFor($user, $property);
    }

    /**
     * TCK-445 — LA définition du côté donneur d'ordre, et la seule.
     *
     * `MaintenanceRequestController::store()` en portait une copie littérale sous le nom
     * `$isStaff`, et `update()` n'en portait aucune : c'est cette asymétrie entre deux chemins du
     * même contrôleur sur le même champ qui a signé l'oubli. Les deux chemins lisent désormais
     * cette méthode — une divergence ne peut plus se produire sans être écrite ici.
     *
     * ⚠ Principe non négociable n°2 : la capacité se juge pour un couple *(utilisateur, agence)*.
     * `$user->agency_id` est l'accesseur de compatibilité qui dérive l'agence du profil ACTIF
     * — la colonne du même nom sur la table des utilisateurs n'existe plus en base depuis
     * TCK-142. Le `&&` en tête n'est donc pas une précaution contre `null`, c'est le refus
     * d'un utilisateur sans agence active.
     *
     * ⚠ Cette phrase évite délibérément d'écrire la colonne disparue sous sa forme
     * `table.colonne` : `NoLegacyUserTypeTest` scanne le TEXTE de `app/` et ne distingue pas
     * un commentaire d'un appel. La reformuler « plus clairement » avec le littéral fait
     * rougir la garde — ce qui est le comportement voulu, un scan de texte ne pouvant pas
     * juger de l'intention.
     *
     * TCK-900 (P20.02) — `$staffAgencyId`, facultatif, fournit l'agence du personnel déjà résolue
     * (une ressource de liste la lit une fois par requête) ; il n'est appelé qu'au besoin, comme
     * `staffAgencyId()` qu'il remplace. La règle reste ici.
     *
     * @param  (\Closure(): ?int)|null  $staffAgencyId
     */
    public static function isPrincipalFor(User $user, ?Property $property, ?\Closure $staffAgencyId = null): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        if ($property === null) {
            return false;
        }

        // TCK-1720 (P160.02) — le créateur du bien n'y est donneur d'ordre AU TITRE DE BAILLEUR que s'il
        // en est le bailleur ({@see BailleurDuBien}) ; l'agent qui l'a saisi l'est au titre du personnel,
        // par la branche ci-dessous, et ses capacités `maintenance.*` le jugent.
        if (BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property)) {
            return true;
        }

        // TCK-592 — un bailleur n'est donneur d'ordre que de SES biens (ligne ci-dessus) ; le
        // personnel (TCK-587), de ceux de l'agence de son profil actif.
        $staffAgencyId = $staffAgencyId !== null ? $staffAgencyId() : $user->staffAgencyId();

        return $staffAgencyId !== null && (int) $property->agency_id === $staffAgencyId;
    }

    /**
     * TCK-306 — reprise de `MaintenanceQuoteController::authorizeProvider()` : le prestataire
     * ASSIGNÉ, et lui seul, soumet un devis. Ni le propriétaire ni l'agence.
     */
    public function actAsProvider(User $user, MaintenanceRequest $request): bool
    {
        return $user->agitEnConsole() || $this->isAssignedProvider($user, $request);
    }

    /**
     * TCK-592 — le prestataire ASSIGNÉ, tant qu'il est assignable au bien : profil actif et
     * collaboration active avec l'agence du bien (ou membre de son équipe). Une collaboration finie
     * ou un profil suspendu retirent l'accès, historique compris.
     */
    private function isAssignedProvider(User $user, MaintenanceRequest $request): bool
    {
        // TCK-3006 — la branche de lecture, écrite une fois avec sa forme SQL.
        return InterventionsLisibles::estPrestataireAssigne($user, $request);
    }
}
