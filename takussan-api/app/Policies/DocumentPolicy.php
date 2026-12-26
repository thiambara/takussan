<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Lecture\ClientsLisibles;
use App\Services\Lecture\InventairesLisibles;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Model\DocumentShareLinkService;
use App\Services\Property\BailleurDuBien;
use App\Support\ImpersonationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletingScope;

/**
 * TCK-306 — reprise EXACTE de `DocumentController::authorizeAccess()` / `authorizeManage()` /
 * `authorizeUpload()` et de `DocumentVersionController::ensureCanActOn()` /
 * `checkDocumentableAccess()`.
 *
 * **Ces deux contrôleurs portaient la MÊME règle en double**, et le dépôt le savait : le docblock
 * de `checkDocumentableAccess()` disait « Mirrors DocumentController::authorizeUpload() without
 * the abort_unless ». *Un commentaire qui annonce une duplication ne la corrige pas — il la
 * documente, et il vieillit avec elle.* Sept branches polymorphes recopiées à l'identique : la
 * première divergence aurait été invisible.
 */
class DocumentPolicy extends BasePolicy
{
    /**
     * Lire un document : super-admin, celui qui l'a téléversé, ou quiconque a accès au modèle
     * auquel il est rattaché. Le porteur se lit corbeille comprise ({@see Document::porteur()}) ; un document
     * dont le porteur n'existe plus est refusé, au téléverseur aussi (TCK-3251).
     *
     * TCK-697, puis TCK-3316 (P276.03, ADR-0055 § 3) — sous impersonation, une pièce est refusée à tous,
     * quel que soit son porteur ({@see self::pieceFermeeParLaSession()}).
     */
    public function view(User $user, Model $model): bool
    {
        if (! $model instanceof Document) {
            return false;
        }

        if (self::pieceFermeeParLaSession($model)) {
            return false;
        }

        // TCK-2759 (ADR-0099, amendement du 2026-11-12, § 3) — un document INTERNE ne se lit que par le
        // lecteur des documents internes de sa fiche : ni la branche du téléverseur ni celle du porteur
        // ne valent pour lui (la seconde ouvrirait au sujet, la première au téléverseur parti).
        // TCK-3693 (P309.03) — son téléverseur le garde tant qu'il est du personnel actif de l'agence.
        if ($model->is_internal) {
            return $this->litLInterne($user, $model);
        }

        // P218.06 (TCK-2295) — le téléverseur, selon la règle d'auteur (ADR-0031, amendement du
        // 2026-10-25, D3) : l'agent suspendu ou retiré n'y entre plus par sa seule signature.
        if ($user->agitEnConsole() || $this->televerseurGarde($user, $model, writing: false)) {
            return true;
        }

        // TCK-2909 — une pièce KYC de profil (CNI, RIB, NINEA) ne s'ouvre jamais par la branche du
        // porteur : depuis que le personnel de l'agence atteint le profil du bailleur, elle ouvrirait à
        // l'agence ce que seul le titulaire et le super-admin lisent. TCK-3325 (P273.08) — le bailleur titulaire
        // lit la sienne, même téléversée par un autre.
        $documentable = $model->porteur();
        if ($model->isProfilePiece()) {
            return $documentable instanceof OwnerProfile && $this->estSonProfil($user, $model);
        }

        return $documentable !== null && $this->reaches($user, $documentable, writing: false);
    }

    /**
     * TCK-3316 (P276.03, ADR-0055 § 3) — sous impersonation, une pièce (`Document::PIECE_TYPES`) ne se lit
     * pas : ni la fiche, ni une liste, ni un nom de fichier, qu'elle soit d'un profil, d'un candidat ou de son
     * garant. L'opérateur la lit sous son nom, par la console. Toute lecture qui ne passe ni par `view` ni par
     * {@see self::sansPiecesSousSession()} (une relation déjà chargée) la demande ici.
     */
    public static function pieceFermeeParLaSession(Document $document): bool
    {
        return $document->isPiece() && app(ImpersonationContext::class)->active();
    }

    /**
     * La forme SQL de {@see self::pieceFermeeParLaSession()}, posée par chaque portée de cette policy :
     * les listes, le coffre, la recherche, les comptes et les documents récents en héritent.
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    private static function sansPiecesSousSession(Builder $query): Builder
    {
        return app(ImpersonationContext::class)->active() ? $query->excludingPieces() : $query;
    }

    /**
     * Administrer un document : super-admin ou celui qui l'a téléversé, **et personne d'autre** —
     * ni l'agence, ni le propriétaire du modèle rattaché.
     *
     * ⚠ C'est la règle la plus étroite du lot, et elle diverge de `view()` bien plus qu'ailleurs.
     * `DocumentVersionController` employait pourtant `ensureCanActOn()` — donc la règle de
     * `view()` — pour ses DEUX helpers, `authorizeAccess` comme `authorizeManage`. Les deux
     * contrôleurs ne s'accordaient donc pas sur ce que « gérer un document » veut dire ; la
     * migration conserve chaque appel sur l'ability qu'il exerçait réellement, elle ne les
     * réconcilie pas en douce.
     *
     * TCK-587 (ADR-0031 §2, passe 2 N2) — un téléverseur suspendu comme bailleur dans l'agence du
     * porteur le lit encore, il ne le modifie ni ne le supprime plus.
     */
    public function update(User $user, Model $model): bool
    {
        if (! $model instanceof Document) {
            return false;
        }

        // P218.06 (TCK-2295) — `landlordWrites` gardé, et la règle d'auteur en écriture.
        return $user->agitEnConsole()
            || ($this->landlordWrites($user, $model->uploaded_by, $this->agencyOf($model))
                && $this->televerseurGarde($user, $model, writing: true));
    }

    /**
     * Partager un document par lien public : super-admin, le téléverseur, le propriétaire du
     * porteur (`user_id`), ou le personnel de l'agence du porteur — la règle de
     * `StoreDocumentShareLinkRequest`, qui la reprenait d'un contrôleur (TCK-305) et y délègue
     * désormais.
     *
     * TCK-587 (ADR-0031 §2, passe 2 N2) — publier un lien est une écriture : un bailleur suspendu
     * dans l'agence du porteur ne publie plus de lien vers un document de cette agence.
     *
     * TCK-3144 (P260.01) — le « propriétaire du porteur » d'un bien est son BAILLEUR, pas l'agent qui
     * l'a saisi ({@see self::titulairePartage()}).
     */
    public function share(User $user, Model $model): bool
    {
        // TCK-3202 (P260.04) — un lien vers un document au porteur supprimé ne vaut rien
        // ({@see DocumentShareLinkService::validate()}) : personne n'en crée.
        // TCK-3206 (P260.09, décision du porteur du 2026-12-23) — ni vers la pièce d'un état des lieux, déposant compris.
        return $model instanceof Document
            && $model->documentable !== null
            && ! $model->documentable instanceof Inventory
            && $this->manageShareLinks($user, $model);
    }

    /**
     * TCK-3202 (P260.04) — lister et révoquer les liens d'un document : la règle de {@see self::share()}, qui
     * vaut encore quand le porteur est supprimé, titulaire du porteur compris (TCK-3251).
     */
    public function manageShareLinks(User $user, Model $model): bool
    {
        if (! $model instanceof Document) {
            return false;
        }

        // TCK-3321 (P273.04) — un lien ouvre le fichier à tous : qui ne lit pas le document n'en publie aucun.
        if (! $this->view($user, $model)) {
            return false;
        }

        $porteur = $model->porteur();
        $agencyId = $this->agencyOf($model);

        // TCK-2759 (ADR-0099, amendement du 2026-11-12, § 7) — un document interne : la branche du
        // titulaire du porteur (le sujet de la fiche) ne vaut pas ; son lecteur seul publie un lien.
        if ($model->is_internal) {
            return $this->litLInterne($user, $model);
        }

        return $user->agitEnConsole()
            || ($this->landlordWrites($user, $model->uploaded_by, $agencyId)
                && $this->televerseurGarde($user, $model, writing: true))
            || ($porteur && isset($porteur->user_id) && $this->titulairePartage($user, $porteur, $agencyId))
            // TCK-2909 — jamais une pièce KYC de profil (CNI, RIB, NINEA) par la branche du personnel :
            // elle publiait un lien public vers la pièce d'identité d'un bailleur, que `view` lui refuse.
            || (! $model->isProfilePiece() && $porteur && isset($porteur->agency_id) && ($porteur instanceof Customer
                ? $this->personnelLitLaFiche($user, $porteur)
                : $this->isStaffOf($user, $porteur->agency_id)));
    }

    /**
     * TCK-3144 (P260.01) — le titulaire du porteur (`user_id`) partage. Sur un bien, la colonne désigne
     * aussi bien l'agent qui l'a saisi : `bailleurEcrit`, comme `reaches`. Une fiche client ou un profil
     * désigne son sujet : l'identité suffit.
     */
    private function titulairePartage(User $user, Model $porteur, ?int $agencyId): bool
    {
        return $porteur instanceof Property
            ? $this->bailleurEcrit($user, $porteur->user_id, $agencyId, $porteur)
            : $this->landlordWrites($user, $porteur->user_id, $agencyId);
    }

    /**
     * TCK-2729 5a (décision du porteur du 2026-11-13) — le bailleur BLOQUÉ dans l'agence du document
     * (`OwnerProfileStatus::Blocked` ; le bailleur parti, `inactive`, n'écrit rien : ADR-0108 § 5) voit
     * et révoque les liens de partage publics qu'il a lui-même créés (`created_by_id`) quand il était
     * actif : un lien publié survit au blocage, et le révoquer réduit l'exposition. C'est la seule
     * écriture qui lui reste — il ne crée aucun lien (`share`), et ne voit ni ne révoque ceux des
     * autres. Il faut qu'il lise encore le document (`view`) ; jamais sur un document interne.
     *
     * L'ability juge le DOCUMENT ; chaque lien se juge par {@see self::revokeShareLink()}, et la liste se
     * restreint à ses liens (`DocumentShareLinkController::index`).
     */
    public function manageOwnShareLinks(User $user, Model $model): bool
    {
        if (! $model instanceof Document || $model->is_internal) {
            return false;
        }

        $agencyId = $this->agencyOf($model);

        return $agencyId !== null
            && $user->ownerProfiles()->where('agency_id', $agencyId)->where('status', OwnerProfileStatus::Blocked->value)->exists()
            && $this->view($user, $model);
    }

    /**
     * TCK-1144 (P82.03), puis TCK-2729 5a — révoquer un lien : la règle de sa création, porteur supprimé
     * compris ({@see self::manageShareLinks()}), ou,
     * pour le bailleur bloqué, un lien qu'il a lui-même créé ({@see self::manageOwnShareLinks()}).
     */
    public function revokeShareLink(User $user, Model $model, DocumentShareLink $link): bool
    {
        return $this->manageShareLinks($user, $model)
            || ($link->created_by_id !== null
                && (int) $link->created_by_id === (int) $user->id
                && $this->manageOwnShareLinks($user, $model));
    }

    /**
     * TCK-2759 (ADR-0099, amendement du 2026-11-12, § 3) — LE lecteur des documents internes d'une
     * fiche client, écrit une fois : le super-admin et le personnel ACTIF de l'agence de la fiche qui lit
     * cette fiche (TCK-3693, {@see self::personnelLitLaFiche()}), et JAMAIS le sujet de la fiche
     * (`customers.user_id`), même auteur de la fiche (`added_by_id`) ou membre du personnel. La
     * règle est positive : elle énumère qui lit, au lieu de retirer la branche du client de
     * `reaches()` — dont la branche « auteur encore membre » laisserait passer le bailleur auteur de
     * sa propre fiche (TCK-2757).
     *
     * `view`, `listableOn`, `share`, `setVisibility` et le téléversement la lisent ; sa forme SQL est
     * {@see self::restreindreAuxLecteursDInternes()}.
     */
    public function readsInternalOf(User $user, Customer $customer): bool
    {
        if ($customer->user_id !== null && (int) $customer->user_id === (int) $user->id) {
            return false;
        }

        return $user->agitEnConsole() || $this->personnelLitLaFiche($user, $customer);
    }

    /**
     * TCK-3693 (P309.03, ADR-0099, amendement du 2026-12-25) — la branche du PERSONNEL sur les pièces d'une fiche
     * client : actif dans l'agence de la fiche ET lecteur de cette fiche (`CustomerPolicy::view`). `isStaffOf` seul
     * servait et partageait la pièce d'identité d'un client à l'agent à qui sa fiche est refusée.
     */
    private function personnelLitLaFiche(User $user, Customer $customer): bool
    {
        return $this->isStaffOf($user, $customer->agency_id) && ClientsLisibles::peut($user, $customer);
    }

    /**
     * Lire CE document interne : {@see self::readsInternalOf()}, ou l'avoir téléversé et être encore du personnel
     * actif de l'agence de la fiche sans en être le sujet (ADR-0099, amendement du 2026-11-12, § 3). La recherche
     * (`DocumentSearchService::filtreDeLecture`), bornée aux téléversements de l'appelant, ne lit que cette branche.
     */
    private function litLInterne(User $user, Document $document): bool
    {
        $fiche = $document->porteur();
        if (! $fiche instanceof Customer) {
            return false;
        }

        return $this->readsInternalOf($user, $fiche)
            || ($document->uploaded_by !== null && (int) $document->uploaded_by === (int) $user->id
                && ! ($fiche->user_id !== null && (int) $fiche->user_id === (int) $user->id)
                && $this->isStaffOf($user, $fiche->agency_id));
    }

    /**
     * TCK-2759 — la forme SQL de {@see self::litLInterne()} pour une requête de documents : un
     * document non interne passe ; un document interne ne passe que si sa fiche (corbeille comprise) est
     * d'une agence dont l'appelant est le personnel actif — toute agence pour le super-admin —, que
     * l'appelant n'en est pas le sujet, et qu'il lit la fiche ou a téléversé le document (TCK-3693). Le coffre, l'accueil du locataire et la liste de ses
     * téléversements la posent.
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    public static function restreindreAuxLecteursDInternes(Builder $query, User $user): Builder
    {
        self::sansPiecesSousSession($query);

        $superAdmin = $user->agitEnConsole();
        $agencyId = $superAdmin ? null : $user->staffAgencyId();
        $colonne = $query->getModel()->qualifyColumn('is_internal');
        $televerseur = $query->getModel()->qualifyColumn('uploaded_by');

        return $query->where(fn (Builder $q) => $q->where($colonne, false)
            ->when($superAdmin || $agencyId !== null, fn (Builder $q) => $q->orWhereHasMorph(
                'documentable',
                [Customer::class],
                fn (Builder $c) => $c->withoutGlobalScope(SoftDeletingScope::class)
                    ->when(! $superAdmin, fn (Builder $c) => $c->where('agency_id', $agencyId)
                        ->where(fn (Builder $l) => $l->where($televerseur, $user->id)
                            ->orWhere(fn (Builder $f) => ClientsLisibles::restreindre($f, $user))))
                    ->where(fn (Builder $c) => $c->whereNull('user_id')->orWhere('user_id', '!=', $user->id)),
            )));
    }

    /**
     * TCK-2759 (§ 4) — garder pour l'agence un document qu'on téléverse sur ce porteur : une fiche
     * client, par le lecteur de ses documents internes. Le contrôleur en tire aussi le défaut (vrai
     * pour lui, faux pour tout autre).
     */
    public function keepsInternalOn(User $user, Model $documentable): bool
    {
        return $documentable instanceof Customer && $this->readsInternalOf($user, $documentable);
    }

    /**
     * TCK-2759 (§ 4) — basculer la visibilité d'un document (`PATCH /api/documents/{id}/visibility`) :
     * sur une fiche client, le lecteur de ses documents internes — tout le personnel actif qui lit la
     * fiche, pas seulement le téléverseur ; jamais le sujet, un bailleur ni une autre agence.
     * `update` (le téléverseur seul) garde le fichier et ses versions. Sur un autre porteur, le
     * personnel de son agence passe, et reçoit 422 `document.internal_customer_only` : le drapeau n'y
     * vaut pas.
     */
    public function setVisibility(User $user, Model $model): bool
    {
        if (! $model instanceof Document) {
            return false;
        }

        $porteur = $model->porteur();
        if ($porteur instanceof Customer) {
            return $this->readsInternalOf($user, $porteur);
        }

        return $user->agitEnConsole() || $this->isStaffOf($user, $this->agencyOf($model));
    }

    /** L'agence du porteur : sa colonne `agency_id`, ou l'agence elle-même. Nulle pour un `User`. */
    private function agencyOf(Document $document): ?int
    {
        $porteur = $document->porteur();

        if ($porteur instanceof Agency) {
            return (int) $porteur->id;
        }

        return isset($porteur?->agency_id) ? (int) $porteur->agency_id : null;
    }

    /**
     * P218.06 (TCK-2295) — ADR-0031, amendement du 2026-10-25 (D3) : la branche du TÉLÉVERSEUR
     * (`uploaded_by`) suit la règle d'auteur. Elle vaut si le porteur est sans agence, si c'est une
     * pièce du propre profil du téléverseur, si le téléverseur est encore membre de l'agence
     * (`isMemberAt`), ou :
     *
     * - en lecture, s'il y détient un profil propriétaire de tout statut (l'exception de l'état
     *   des lieux, B.3 : le bailleur bloqué garde la lecture) ;
     * - en écriture, si une autre branche le fait atteindre le porteur en écriture (`reaches`) :
     *   le locataire et le client gardent les gestes sur la pièce qu'ils ont jointe.
     *
     * Le relevé par sonde (TCK-2295) l'a établi : tout lecteur légitime qui a téléversé sans être
     * membre atteint le porteur par une branche qui n'est pas d'auteur. La règle n'atteint que le
     * personnel parti. Forme SQL : {@see self::restreindreAuTeleverseur()}.
     */
    private function televerseurGarde(User $user, Document $document, bool $writing): bool
    {
        if ($document->uploaded_by === null || (int) $document->uploaded_by !== $user->id) {
            return false;
        }

        $agencyId = self::agenceDeLaRegle($document);
        $porteur = $document->porteur();
        // TCK-3251 — un porteur qui n'existe plus n'est pas un porteur sans agence.
        if ($porteur === null) {
            return false;
        }
        // TCK-3321 (P273.04) — les pièces d'une demande de passage en agence suivent la demande : son déposant ne
        // les garde qu'en restant administrateur.
        if ($porteur instanceof AgencyUpgradeRequest) {
            return $this->litLaDemande($user, $porteur);
        }
        if ($agencyId === null || $this->estSonProfil($user, $document)) {
            return true;
        }

        if (self::auteurEncoreMembre($user, $document->uploaded_by, $agencyId)) {
            return true;
        }

        return $writing
            ? $this->reaches($user, $porteur, writing: true)
            : $user->ownerProfiles()->where('agency_id', $agencyId)->exists();
    }

    /** TCK-3321 (P273.04) — les pièces d'une demande de passage en agence se lisent par les lecteurs de la demande. */
    private function litLaDemande(User $user, AgencyUpgradeRequest $demande): bool
    {
        return app(AgencyUpgradeRequestPolicy::class)->view($user, $demande);
    }

    /**
     * TCK-3321 — les agences que l'appelant administre : la forme liste de {@see self::litLaDemande()}, lue par
     * {@see self::restreindreAuTeleverseur()} et par le filtre de la recherche.
     *
     * @return list<int>
     */
    public static function agencesAdministrees(User $user): array
    {
        return $user->agencyAdminProfiles()->active()->pluck('agency_id')
            ->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    /** Une pièce rattachée à un profil que l'utilisateur détient lui-même. */
    private function estSonProfil(User $user, Document $document): bool
    {
        return in_array($document->documentable_type, Document::PROFILE_TYPES, true)
            && (int) ($document->porteur()?->user_id ?? 0) === $user->id;
    }

    /**
     * L'agence que la règle d'auteur juge : celle du porteur, et pour un état des lieux, qui n'a pas
     * de colonne `agency_id`, celle de son bien. {@see self::agencyOf()} reste tel quel pour
     * `landlordWrites` et `share`.
     */
    private static function agenceDeLaRegle(Document $document): ?int
    {
        $porteur = $document->porteur();
        if ($porteur instanceof Inventory) {
            $agencyId = InventairesLisibles::bien($porteur)?->agency_id;

            return $agencyId !== null ? (int) $agencyId : null;
        }

        if ($porteur instanceof Agency) {
            return (int) $porteur->id;
        }

        return isset($porteur?->agency_id) ? (int) $porteur->agency_id : null;
    }

    /**
     * P218.06 (TCK-2295) — la forme SQL de {@see self::televerseurGarde()} en lecture, pour la liste
     * de `DocumentController::index` (« ses propres téléversements ») : sont retirés les documents
     * dont le porteur est d'une agence où l'appelant n'est ni membre ni propriétaire de tout statut,
     * sauf s'il atteint le porteur par une branche qui n'est pas d'auteur (locataire du bail ou de l'état des lieux, client
     * de la réservation ou de la fiche, titulaire du profil), et ceux dont le porteur n'existe plus. Un
     * porteur en corbeille se juge comme en place (TCK-3251).
     *
     * TCK-2759 — un document interne n'y passe que pour son lecteur
     * ({@see self::restreindreAuxLecteursDInternes()}) : `view` ne l'ouvre pas au seul téléverseur.
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    public static function restreindreAuTeleverseur(Builder $query, User $user): Builder
    {
        $gardees = self::agencesGardeesDuTeleverseur($user);

        $horsAgence = fn (Builder $q, string $colonne = 'agency_id') => $q
            ->whereNotNull($colonne)
            ->when($gardees !== [], fn (Builder $q) => $q->whereNotIn($colonne, $gardees));

        self::restreindreAuxLecteursDInternes($query, $user);

        return $query
            ->where('uploaded_by', $user->id)
            ->whereHasMorph('documentable', Document::PORTEURS, fn (Builder $q) => $q->withoutGlobalScope(SoftDeletingScope::class))
            // `whereNot(whereHasMorph)` et non `whereDoesntHaveMorph`, qui écarterait aussi tout
            // document d'un type hors de la liste (un `User`, un profil de prestataire).
            ->whereNot(fn (Builder $q) => $q->whereHasMorph('documentable', Document::PORTEURS_D_AGENCE, function (Builder $q, string $type) use ($user, $horsAgence): void {
                $q->withoutGlobalScope(SoftDeletingScope::class);
                match ($type) {
                    Agency::class => $horsAgence($q, 'id'),
                    // P257.02 — le bien corbeille comprise, comme {@see self::agenceDeLaRegle()} ; le
                    // locataire lit la fiche, donc la pièce qu'il y a jointe.
                    Inventory::class => $q
                        ->whereHas('property', fn (Builder $p) => $horsAgence($p->withoutGlobalScope(SoftDeletingScope::class)))
                        ->whereDoesntHave('tenant', fn (Builder $t) => $t->where('user_id', $user->id)),
                    Lease::class => $horsAgence($q)
                        ->whereDoesntHave('tenant', fn (Builder $t) => $t->where('user_id', $user->id)),
                    Booking::class => $horsAgence($q)
                        ->whereDoesntHave('customer', fn (Builder $c) => $c->where('user_id', $user->id)),
                    Customer::class => $horsAgence($q)
                        ->where(fn (Builder $c) => $c->whereNull('user_id')->orWhere('user_id', '!=', $user->id)),
                    OwnerProfile::class, AgentProfile::class, AgencyAdminProfile::class => $horsAgence($q)
                        ->where('user_id', '!=', $user->id),
                    // TCK-3321 — les seuls administrateurs de l'agence, déposant compris.
                    AgencyUpgradeRequest::class => $q->whereNotIn('agency_id', self::agencesAdministrees($user)),
                    default => $horsAgence($q),
                };
            }));
    }

    /**
     * P218.06 (TCK-2295) — les agences où la règle d'auteur garde les téléversements de l'appelant :
     * celles dont il est membre ({@see MembershipCapabilityResolver::memberAgencyIds()}), plus celles où
     * il tient un profil de bailleur DE TOUT STATUT (l'exception de l'état des lieux, B.3). Bornée par
     * ses agences, jamais par ses documents : {@see self::restreindreAuTeleverseur()} et le filtre de la
     * recherche (TCK-2781, `DocumentSearchService::filtreDeLecture`) la lisent.
     *
     * @return list<int>
     */
    public static function agencesGardeesDuTeleverseur(User $user): array
    {
        return collect(app(MembershipCapabilityResolver::class)->memberAgencyIds($user))
            ->merge($user->ownerProfiles()->pluck('agency_id'))
            ->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    /**
     * TCK-2655 (ADR-0099 §1) — la lecture d'une CIBLE (bien, bail, fiche client, profil, état des
     * lieux) : la branche `reaches()` de {@see self::view()}, en lecture. Pour une cible donnée elle
     * ne dépend pas du document : la liste l'évalue une fois, au lieu de la recopier en SQL.
     */
    public function readsTarget(User $user, Model $documentable): bool
    {
        return $this->reaches($user, $documentable, writing: false);
    }

    /**
     * TCK-2655 (ADR-0099 §1) — LA forme liste de {@see self::view()} pour les documents d'une cible.
     * `view` = super-admin ∨ téléverseur gardé ∨ `reaches(porteur)`. Sur une cible fixe, `reaches` est
     * une constante : vraie, la liste rend tous les documents de la cible, quel qu'en soit l'auteur ;
     * fausse, elle rend ceux que la règle d'auteur ouvre ({@see self::restreindreAuTeleverseur()}, sa
     * forme SQL). Aucune branche n'est écrite deux fois.
     *
     * Le super-admin reste sur ses téléversements (TCK-820) : il n'a pas de liste de plateforme, et
     * ouvre un document par son identifiant, journalisé. L'exclusion des pièces de profil sous
     * impersonation (TCK-697) est posée par l'appelant, comme pour la liste sans cible.
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    public static function listableOn(Builder $query, User $user, Model $target): Builder
    {
        self::sansPiecesSousSession($query)->where('documentable_type', $target::class)->where('documentable_id', $target->getKey());

        // TCK-2759 (ADR-0099, amendement du 2026-11-12, « Ce que le § 1 devient ») — sur une fiche
        // client, la ligne compte aussi : qui n'en lit pas les documents internes n'en liste aucun, hors les siens.
        if ($target instanceof Customer) {
            self::restreindreAuxLecteursDInternes($query, $user);
        }

        if (! $user->agitEnConsole() && app(self::class)->readsTarget($user, $target)) {
            // TCK-2909 — sur un profil, la branche du porteur n'ouvre pas les pièces KYC (`view`) au personnel.
            // TCK-3325 — le bailleur titulaire liste toutes les siennes.
            $titulaire = $target instanceof OwnerProfile && (int) $target->user_id === $user->id;

            return ! $titulaire && in_array($target::class, Document::PROFILE_TYPES, true)
                ? $query->where(fn (Builder $q) => $q->excludingProfilePieces()
                    ->orWhereIn('id', self::restreindreAuTeleverseur(Document::query(), $user)->select('id')))
                : $query;
        }

        return self::restreindreAuTeleverseur($query, $user);
    }

    /**
     * TCK-2841 (ADR-0099, amendement du 2026-11-14, « un bien et ses baux, en une lecture ») — la forme
     * liste de {@see self::view()} pour l'arbre d'un bien : le bien et ses baux HORS BROUILLON, passés
     * compris. Chaque cible de l'arbre se juge comme le fait {@see self::listableOn()} pour une seule :
     * lisible (`readsTarget`), tous ses documents ; illisible, ceux que la règle d'auteur ouvre. Le bien
     * lisible n'ouvre donc pas ses baux : le locataire ne lit que son bail, l'ancien bailleur que le
     * sien, le bailleur du bien pas le bail de son prédécesseur.
     *
     * Les baux sont lus une fois, avec leur locataire, et les capacités jugées sous `primed` : le
     * nombre de requêtes ne dépend pas du nombre de baux (AC5).
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    public static function listableOnPropertyAndLeases(Builder $query, User $user, Property $property): Builder
    {
        $baux = $property->leases()->where('status', '!=', LeaseStatus::Draft->value)->with('tenant')->get();
        // Les profils de l'appelant chargés une fois, comme le coffre : `isStaffOf` relit sinon son agence
        // (`User::getAgencyIdAttribute`, hors profil actif) à chaque bail — quatre requêtes par bail pour
        // le locataire.
        $user->loadMissing(['ownerProfiles', 'agentProfiles', 'agencyAdminProfiles', 'serviceProviderProfile']);
        $agences = $baux->pluck('agency_id')->push($property->agency_id);

        return MembershipCapabilityResolver::primed([$user->id], $agences, function () use ($query, $user, $property, $baux): Builder {
            $policy = app(self::class);
            $lisibles = [];
            $autres = [];
            foreach ([$property, ...$baux->all()] as $cible) {
                // Le super-admin reste sur ses téléversements (TCK-820), comme `listableOn`.
                if (! $user->agitEnConsole() && $policy->readsTarget($user, $cible)) {
                    $lisibles[$cible::class][] = (int) $cible->getKey();
                } else {
                    $autres[$cible::class][] = (int) $cible->getKey();
                }
            }

            $deCibles = function (Builder $q, array $parClasse): void {
                foreach ($parClasse as $classe => $ids) {
                    $q->orWhere(fn (Builder $c) => $c->where('documentable_type', $classe)->whereIn('documentable_id', $ids));
                }
            };

            return self::sansPiecesSousSession($query)->where(function (Builder $any) use ($deCibles, $lisibles, $autres, $user): void {
                $deCibles($any, $lisibles);
                if ($autres !== []) {
                    $any->orWhereIn('id', self::restreindreAuTeleverseur(
                        Document::query()->where(fn (Builder $q) => $deCibles($q, $autres)),
                        $user,
                    )->select('id'));
                }
            });
        });
    }

    /**
     * TCK-2895 (ADR-0099, amendement du 2026-11-15, « le coffre de l'agence ») — LA portée de la cible
     * `agency` : les documents des biens de l'agence du profil actif, de ses baux HORS BROUILLON (par
     * `leases.agency_id`, la colonne que lit `reaches`) et de l'agence elle-même, pour son personnel
     * ACTIF (`staffAgencyId()`). Pour lui, `view` = `reaches(porteur)` = `isStaffOf(agence du porteur)` :
     * vrai sur chaque ligne retenue (aucune n'est interne : le drapeau ne vaut que sur une fiche client).
     * Hors du personnel actif — locataire, bailleur, prestataire, agent retiré, super-admin (TCK-820) — :
     * rien. L'arbre (`AgencyDocumentVault`) et la liste (`filter[agency]=current`) la lisent toutes deux.
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    public static function listableOnAgency(Builder $query, User $user): Builder
    {
        $agencyId = $user->agitEnConsole() ? null : $user->staffAgencyId();
        if ($agencyId === null) {
            return $query->whereRaw('1 = 0');
        }

        return self::sansPiecesSousSession($query)->whereHasMorph('documentable', [Property::class, Lease::class, Agency::class], function (Builder $q, string $type) use ($agencyId): void {
            match ($type) {
                Agency::class => $q->whereKey($agencyId),
                // Le bail se range sous son bien : un bail dont le bien n'est pas (ou plus) de l'agence
                // n'a pas de nœud dans l'arbre, et la liste ne rend que ce que l'arbre compte.
                Lease::class => $q->where('agency_id', $agencyId)->where('status', '!=', LeaseStatus::Draft->value)
                    ->whereHas('property', fn (Builder $p) => $p->where('agency_id', $agencyId)),
                default => $q->where('agency_id', $agencyId),
            };
        });
    }

    /**
     * TCK-587 — supprimer un document : la règle d'`update()`, inchangée (le téléverseur seul).
     *
     * `DocumentController::destroy` autorisait par `update` ; il autorise désormais par `delete`,
     * et cette surcharge est ce qui l'empêche d'être fermé à tous : `BasePolicy::delete()` sans
     * capacité déclarée n'accorde qu'au super-admin.
     */
    public function delete(User $user, Model $model): bool
    {
        // TCK-1062 (P64.03) — une pièce de profil vérifiée ne se supprime pas par son titulaire :
        // supprimée en douceur, son fichier partirait au bout de 90 jours (`media:cleanup`), contre
        // les 5 ans de la politique. Le super-admin garde le geste (décision du porteur, 2026-10-20).
        if ($model instanceof Document && $model->is_verified && $model->isProfilePiece() && ! $user->agitEnConsole()) {
            return false;
        }

        return $this->update($user, $model);
    }

    /**
     * TCK-306 — reprise de `authorizeUpload()` : a-t-on accès au modèle porteur ?
     *
     * Sept branches, une par type de `documentable`. Elles ne se déduisent pas les unes des
     * autres : `Property` regarde `user_id`, `Lease` ajoute le locataire, `Customer` regarde DEUX
     * colonnes de propriété, `User` n'autorise que soi-même, et `Agency` compare l'agence à
     * l'identifiant du modèle et non à une colonne `agency_id`.
     *
     * TCK-587 (ADR-0031) — chaque « périmètre d'agence » est le PERSONNEL de l'agence : un bailleur
     * de l'agence lisait les documents des biens, baux, réservations, clients et de l'agence d'un
     * autre bailleur.
     *
     * TCK-1142 (P82.02, ADR-0031 §2) — joindre un document est une ÉCRITURE : le bailleur suspendu
     * dans l'agence du porteur n'y rattache plus de pièce (`landlordWrites`). La LECTURE (`view()`)
     * lui reste, d'où le partage en `reaches()` : remplacer les comparaisons dans cette seule
     * méthode, que `view()` appelait, lui aurait aussi retiré la lecture des documents de son bail.
     */
    public function attachTo(User $user, Model $documentable): bool
    {
        return $this->reaches($user, $documentable, writing: true);
    }

    /**
     * L'accès au porteur, en lecture (`view()`) ou en écriture (`attachTo()`). Les deux ne
     * diffèrent que sur les branches du bailleur : en écriture, elles passent par `bailleurEcrit`
     * (TCK-2027 : `landlordWrites` avant), en lecture par `BailleurDuBien::est`.
     */
    private function reaches(User $user, Model $documentable, bool $writing): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        // TCK-2027 (P190.05) — `$bailleur` ne reçoit que des colonnes de BAILLEUR
        // (`properties.user_id`, `leases.landlord_id`) : l'utilisateur désigné n'en est le bailleur
        // qu'au sens de `BailleurDuBien`, de tout statut en lecture, non bloqué en écriture.
        // L'agent qui a saisi le bien entre par la branche du personnel, et seulement actif. Les
        // colonnes d'AUTEUR (`uploaded_by`, `conducted_by`, `created_by_id`) restent jugées à part.
        $bailleur = fn (mixed $landlordId, mixed $agencyId, Model $porteur): bool => $writing
            ? $this->bailleurEcrit($user, $landlordId, $agencyId, $porteur)
            : BailleurDuBien::est($user, $landlordId, $agencyId, $porteur);

        if ($documentable instanceof Property) {
            return $bailleur($documentable->user_id, $documentable->agency_id, $documentable)
                || $this->isStaffOf($user, $documentable->agency_id);
        }

        if ($documentable instanceof Lease) {
            return $bailleur($documentable->landlord_id, $documentable->agency_id, $documentable)
                || $this->isStaffOf($user, $documentable->agency_id)
                || ($documentable->tenant && $documentable->tenant->user_id === $user->id);
        }

        if ($documentable instanceof Booking) {
            // TCK-3251 — le bien corbeille comprise : le bailleur garde la lecture.
            $property = $documentable->property ?? Property::withTrashed()->find($documentable->property_id);

            // P218.06 (TCK-2295) — le créateur encore membre (règle d'auteur, comme
            // `BookingPolicy::view`) ; le client du tunnel public garde les documents de sa
            // réservation par la branche du client, en lecture comme pour en joindre.
            return self::auteurEncoreMembre($user, $documentable->created_by_id, $documentable->agency_id)
                || ($documentable->customer && $documentable->customer->user_id === $user->id)
                || ($property && $bailleur($property->user_id, $property->agency_id, $property))
                || $this->isStaffOf($user, $documentable->agency_id);
        }

        if ($documentable instanceof Customer) {
            // P218.06 (TCK-2295) — l'auteur de la fiche encore membre, comme `CustomerPolicy`.
            return self::auteurEncoreMembre($user, $documentable->added_by_id, $documentable->agency_id)
                || $documentable->user_id === $user->id
                || $this->personnelLitLaFiche($user, $documentable);
        }

        if ($documentable instanceof User) {
            return $documentable->id === $user->id;
        }

        if ($documentable instanceof OwnerProfile) {
            // TCK-2909 (ADR-0099 § 5) — le profil du bailleur dans une agence : son titulaire le lit
            // (le mandat que l'agence y a déposé), le personnel de cette agence le lit et y dépose.
            // Les pièces KYC du profil restent fermées à la branche du porteur (`view`).
            return (! $writing && $documentable->user_id !== null && (int) $documentable->user_id === $user->id)
                || $this->isStaffOf($user, $documentable->agency_id);
        }

        if ($documentable instanceof Agency) {
            // TCK-587 — les documents de l'AGENCE elle-même (KYC, statuts) : son personnel seul.
            return $this->isStaffOf($user, $documentable->id);
        }

        if ($documentable instanceof AgencyUpgradeRequest) {
            // TCK-3321 (P273.04) — les statuts de la société : les administrateurs de l'agence, en lecture. Le
            // dépôt d'une demande est la seule voie qui en joint.
            return ! $writing && $this->litLaDemande($user, $documentable);
        }

        if ($documentable instanceof Inventory) {
            // P257.02 (ADR-0138, amendement du 2026-12-23) — la pièce suit sa fiche porteuse : qui lit
            // l'état des lieux la lit (locataire compris), qui l'écrit en joint une ; bien en corbeille compris.
            return $writing
                ? app(InventoryPolicy::class)->update($user, $documentable)
                : InventairesLisibles::peut($user, $documentable);
        }

        return false;
    }
}
