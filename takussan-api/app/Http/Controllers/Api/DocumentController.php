<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\StoreDocumentRequest;
use App\Http\Requests\Api\UpdateDocumentVisibilityRequest;
use App\Http\Resources\DocumentResource;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Policies\DocumentPolicy;
use App\Services\Documents\AgencyDocumentVault;
use App\Services\Documents\DocumentVisibility;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\Http\ParametreUnique;
use App\Support\ImpersonationContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class DocumentController extends Controller
{
    /**
     * Allow-list of documentable types accepted by the API.
     * Keyed by short alias, value is FQCN.
     */
    protected const ALLOWED_DOCUMENTABLE_TYPES = [
        'property' => Property::class,
        'lease' => Lease::class,
        'booking' => Booking::class,
        'customer' => Customer::class,
        'user' => User::class,
        'agency' => Agency::class,
        'inventory' => Inventory::class,
        // TCK-2909 (ADR-0099 § 5) — le profil d'un bailleur : le mandat signé, déposé par l'agence.
        'owner_profile' => OwnerProfile::class,
    ];

    public function index(Request $request, AgencyDocumentVault $vault): JsonResponse
    {
        $user = $request->user();

        // TCK-820 (P23.04) — ses propres téléversements, pour tous, super-admin compris : aucun écran
        // de la console ne lit cette liste, et elle lui rendait les pièces de toute la plateforme.
        // Le super-admin ouvre toujours un document par son identifiant (`show`), journalisé.
        //
        // P218.06 (TCK-2295) — sous la règle d'auteur de `DocumentPolicy::view` (ADR-0031, amendement du
        // 2026-10-25, D3) : l'agent suspendu ou retiré ne liste plus ce qu'il a téléversé dans l'agence.
        //
        // TCK-2655 (ADR-0099 §1) — AVEC une cible (`filter[documentable_type]` + `filter[documentable_id]`),
        // la liste suit la lecture : tout ce que `view` ouvre sur cette cible, quel qu'en soit l'auteur
        // ({@see DocumentPolicy::listableOn()}). Une cible illisible ou introuvable retombe sur la règle
        // de TCK-820, jamais sur un 403 ou un 404 qui dirait qu'elle existe (TCK-732).
        //
        // TCK-2841 (ADR-0099, amendement du 2026-11-14) — `filter[property_with_leases]={id}` : le bien
        // ET ses baux hors brouillon, chaque cible jugée par sa lecture
        // ({@see DocumentPolicy::listableOnPropertyAndLeases()}). Il prime sur la cible simple ; un
        // identifiant mal formé ou introuvable ne rend rien, sans repli sur la règle de TCK-820 (un bien
        // illisible suit la règle d'auteur, dans l'arbre).
        //
        // TCK-2895 (ADR-0099, amendement du 2026-11-15) — `filter[agency]=current` : les documents de
        // l'agence du profil actif que son arbre compte ({@see DocumentPolicy::listableOnAgency()}), pour
        // son personnel actif ; toute autre valeur ou tout autre appelant ne rend rien. Avec
        // `filter[generated]=1`, ses générés ({@see self::generatedOfAgency()}) ; `filter[generated]=1`
        // sans la cible agence ne rend rien.
        $filter = $request->query('filter');
        $agencyTarget = is_array($filter) && array_key_exists('agency', $filter);
        $currentAgency = $agencyTarget && ParametreUnique::valeur($filter['agency']) === 'current'
            && $user->staffAgencyId() !== null;
        $generated = is_array($filter) && array_key_exists('generated', $filter)
            && in_array(ParametreUnique::valeur($filter['generated']), ['1', 'true'], true);
        if ($generated && $currentAgency) {
            return $this->generatedOfAgency($request, $vault);
        }

        if ($generated || ($agencyTarget && ! $currentAgency)) {
            $base = Document::query()->whereRaw('1 = 0');
        } elseif ($agencyTarget) {
            $base = DocumentPolicy::listableOnAgency(Document::query(), $user);
        } elseif (is_array($filter) && array_key_exists('property_with_leases', $filter)) {
            $property = $this->propertyOf($filter['property_with_leases']);
            $base = $property !== null
                ? DocumentPolicy::listableOnPropertyAndLeases(Document::query(), $user, $property)
                : Document::query()->whereRaw('1 = 0');
        } else {
            $target = $this->targetOf($request);
            $base = $target !== null
                ? DocumentPolicy::listableOn(Document::query(), $user, $target)
                : DocumentPolicy::restreindreAuTeleverseur(Document::query(), $user);
        }

        // TCK-697 (P23.01) — la règle de `DocumentPolicy::view()` : sous impersonation, les pièces
        // rattachées à un profil ne se listent pas.
        if (app(ImpersonationContext::class)->active()) {
            $base->excludingProfilePieces();
        }

        // P16.03 (TCK-785) — la pertinence de `filter[search]` à défaut d'un `sort=`, comme TCK-281 :
        // `defaultSortsWithRelevance()` s'évalue APRÈS `buildQuery()`, qui interroge Meilisearch.
        $query = Document::buildQuery($base, $request);

        // P199.03 (TCK-2165) — le compte par type de toute la liste filtrée : l'écran groupe par
        // type une page triée par date, et le badge d'un groupe comptait les lignes de sa page.
        $parType = $query->getEloquentBuilder()->clone()->toBase()
            ->reorder()
            ->select('type')
            ->selectRaw('COUNT(*) as aggregate')
            ->groupBy('type')
            ->pluck('aggregate', 'type');
        $counts = [];
        foreach (DocumentType::cases() as $type) {
            $counts[$type->value] = (int) ($parType[$type->value] ?? 0);
        }

        // TCK-2655 — les pastilles « expire bientôt » et « à vérifier » de toute la liste filtrée, lues
        // avant la pagination (qui borne la requête).
        $attention = Document::attentionCounts($query->getEloquentBuilder());

        // P20.05 (TCK-901) — le fichier et la version active de chaque ligne se lisent sur `media`
        // chargé une fois pour la page, et non par deux requêtes par document.
        $paginator = $query
            ->defaultSorts(...Document::defaultSortsWithRelevance('-created_at'))
            ->with('media')
            ->paginate();

        // TCK-2895 — la pastille « Générés » de la liste de l'agence.
        $extra = $currentAgency ? ['generated' => $vault->generatedCount($user)] : [];

        return $this->paginated($paginator, DocumentResource::page($paginator, $request), ['counts' => $counts, ...$attention, ...$extra]);
    }

    /**
     * TCK-2895 (ADR-0099, amendement du 2026-11-15, § 5) — les générés de l'agence, dans la forme d'une
     * entrée du coffre (un généré n'est pas un `Document`), chacun avec son contexte, retenus par
     * `filter[search]` (titre, bien, locataire), paginés par le serveur dans l'enveloppe de la liste.
     */
    private function generatedOfAgency(Request $request, AgencyDocumentVault $vault): JsonResponse
    {
        $filter = $request->query('filter');
        $search = is_array($filter) && array_key_exists('search', $filter) ? ParametreUnique::valeur($filter['search']) : null;
        $entries = $vault->generatedEntries($request->user(), $search);

        $perPage = (new Document)->getPerPage();
        $page = max(1, (int) (is_numeric($request->query('page')) ? $request->query('page') : 1));
        $paginator = new LengthAwarePaginator(
            array_slice($entries, ($page - 1) * $perPage, $perPage),
            count($entries),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()],
        );

        return $this->paginated($paginator, $paginator->items(), ['generated' => count($entries)]);
    }

    public function store(StoreDocumentRequest $request): JsonResponse
    {
        $data = $request->validated();

        $fqcn = $this->resolveDocumentableType($data['documentable_type']);
        abort_code_if($fqcn === null, 422, 'document.unsupported_type');

        $user = $request->user();

        // TCK-732 (P03.06) — un porteur interdit rend la même réponse qu'un porteur introuvable :
        // un 403 ici dirait qu'un bien, un bail ou un client d'une autre agence existe.
        $model = $fqcn::query()->find($data['documentable_id']);
        abort_code_if(
            $model === null || ! $user->can('attachTo', [Document::class, $model]),
            404,
            'document.owner_not_found'
        );

        // TCK-2909 — une pièce KYC (CNI, RIB, NINEA) d'un profil passe par son parcours de pièces
        // (`/api/me/…/kyc/upload`), jamais par ce dépôt : déposée ici par l'agence, elle échapperait à
        // la vérification et serait lue par son seul téléverseur.
        abort_code_if(
            in_array($model::class, Document::PROFILE_TYPES, true) && in_array(DocumentType::tryFrom((string) $data['type']), Document::PIECE_TYPES, true),
            422,
            'document.profile_piece_by_kyc'
        );

        $interne = $this->internalAtUpload($request, $user, $model);

        // TCK-3148 (P260.06) — la ligne et son fichier vont ensemble : un fichier refusé, ou que le disque
        // n'écrit pas, ne laisse ni document ni média en base.
        $document = DB::transaction(function () use ($data, $fqcn, $interne, $model, $user): Document {
            $document = Document::create([
                'documentable_id' => $model->getKey(),
                'documentable_type' => $fqcn,
                'uploaded_by' => $user->id,
                'is_internal' => $interne,
                'name' => $data['name'],
                'type' => $data['type'],
                'description' => $data['description'] ?? null,
                'expiry_date' => $data['expiry_date'] ?? null,
                'is_verified' => false,
            ]);

            $document->addMediaFromRequest('file')->toMediaCollection('file');

            return $document;
        });

        return $this->json([
            // TCK-2773 — un document seul : ses auteurs nommés selon le lecteur.
            'data' => DocumentResource::make($document->refresh())->avecAuteurs()->resolve($request),
        ], 201);
    }

    /**
     * TCK-2759 (ADR-0099, amendement du 2026-11-12, §§ 2, 4 et 5) — `is_internal` d'un téléversement :
     *
     * - sans le champ : vrai pour le lecteur des documents internes d'une fiche client (le personnel
     *   qui dépose sur une fiche), faux partout ailleurs — le défaut tombe du côté réparable ;
     * - `true` : 422 `document.internal_customer_only` hors d'une fiche client, puis 403 pour qui n'en
     *   lit pas les documents internes (le client, un bailleur), et 422 `document.internal_own_upload`
     *   pour le sujet de la fiche — rien n'est créé.
     */
    private function internalAtUpload(StoreDocumentRequest $request, User $user, Model $porteur): bool
    {
        if (! $request->has('is_internal')) {
            return $porteur instanceof Customer && ! $this->isSubjectOf($user, $porteur)
                && $user->can('keepsInternalOn', [Document::class, $porteur]);
        }

        if (! $request->boolean('is_internal')) {
            return false;
        }

        abort_code_unless($porteur instanceof Customer, 422, 'document.internal_customer_only');
        $this->authorize('keepsInternalOn', [Document::class, $porteur]);
        abort_code_if($this->isSubjectOf($user, $porteur), 422, 'document.internal_own_upload');

        return true;
    }

    /** TCK-2759 — le sujet de la fiche (`customers.user_id`), dont la pièce n'est jamais interne. */
    private function isSubjectOf(User $user, Customer $customer): bool
    {
        return $customer->user_id !== null && (int) $customer->user_id === (int) $user->id;
    }

    /**
     * TCK-2759 (ADR-0099, amendement du 2026-11-12) — `PATCH /api/documents/{document}/visibility` :
     * garder pour l'agence, ou montrer au client, un document de fiche client
     * ({@see DocumentVisibility}). Autorisé par `DocumentPolicy::setVisibility()`.
     */
    public function visibility(UpdateDocumentVisibilityRequest $request, Document $document, DocumentVisibility $visibility): JsonResponse
    {
        $document = $visibility->change($document, $request->boolean('is_internal'), $request->user());

        return $this->json([
            // TCK-2773
            'data' => DocumentResource::make($document)->avecAuteurs()->resolve($request),
        ]);
    }

    public function show(Request $request, Document $document, PersonalDataAccessLogger $accessLog): JsonResponse
    {
        $this->authorize('view', $document);
        $accessLog->recordPlatformPieceRead($request->user(), $document);

        return $this->json([
            // TCK-2773 — la fiche : qui a ajouté, vérifié, versionné, selon le lecteur.
            'data' => DocumentResource::make($document)->avecAuteurs()->resolve($request),
        ]);
    }

    /**
     * Toujours refusé : vérifier un document est un geste de plateforme, que cette route d'agence n'accorde
     * à personne (ADR-0144 § 5). Il se rouvre par une route `/api/admin`, si le besoin naît (TCK-3090).
     */
    public function verify(Document $document): never
    {
        abort_code(403, 'document.verify_forbidden');
    }

    public function destroy(Request $request, Document $document): JsonResponse
    {
        $this->authorize('delete', $document);
        $document->delete();

        return $this->json([], 204);
    }

    /**
     * TCK-2655 — la cible d'une liste : un type de {@see Document::TARGET_ALIASES} et UN identifiant
     * scalaire, qui désignent une ligne existante, corbeille comprise (TCK-3251 : la fiche d'un document au
     * porteur supprimé s'ouvre encore). Toute autre forme (liste, tableau, type inconnu, ligne absente) n'est
     * pas une cible.
     */
    private function targetOf(Request $request): ?Model
    {
        $filter = $request->query('filter');
        if (! is_array($filter)) {
            return null;
        }

        $class = Document::targetClass($filter['documentable_type'] ?? null);
        $id = $filter['documentable_id'] ?? null;
        if ($class === null || ! is_string($id) || ! ctype_digit($id) || strlen($id) > 18) {
            return null;
        }

        return $class::query()->withoutGlobalScope(SoftDeletingScope::class)->find((int) $id);
    }

    /** TCK-2841 — le bien d'un `filter[property_with_leases]` : UN identifiant scalaire d'une ligne existante, corbeille comprise. */
    private function propertyOf(mixed $id): ?Property
    {
        if (! is_string($id) || ! ctype_digit($id) || strlen($id) > 18) {
            return null;
        }

        return Property::withTrashed()->find((int) $id);
    }

    protected function resolveDocumentableType(string $type): ?string
    {
        $type = strtolower($type);
        if (isset(self::ALLOWED_DOCUMENTABLE_TYPES[$type])) {
            return self::ALLOWED_DOCUMENTABLE_TYPES[$type];
        }

        // Also accept the FQCN directly.
        foreach (self::ALLOWED_DOCUMENTABLE_TYPES as $fqcn) {
            if (strtolower($fqcn) === $type) {
                return $fqcn;
            }
        }

        return null;
    }
}
