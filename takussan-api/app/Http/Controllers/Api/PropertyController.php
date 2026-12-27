<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\AssignAgentPropertyRequest;
use App\Http\Requests\Api\StorePropertyRequest;
use App\Http\Requests\Api\UpdateStatusPropertyRequest;
use App\Http\Requests\Api\UpdateVisibilityPropertyRequest;
use App\Http\Requests\PropertyBulkArchiveRequest;
use App\Http\Requests\PropertyBulkAssignRequest;
use App\Http\Requests\PropertyBulkVisibilityRequest;
use App\Http\Requests\PropertyDuplicateRequest;
use App\Http\Requests\UpdatePropertyRequest;
use App\Http\Resources\PropertyResource;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use App\Models\User;
use App\Notifications\PropertyProposedNotification;
use App\Services\Billing\QuotaResolver;
use App\Services\Maintenance\MaintenanceSummary;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\EtatPublicDuBien;
use App\Services\Property\GestesDuBien;
use App\Services\Property\MotifsHorsLigne;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Property\PropertyBulkArchiveService;
use App\Services\Property\PropertyBulkAssignService;
use App\Services\Property\PropertyBulkVisibilityService;
use App\Services\Property\PropertyDuplicationService;
use App\Services\Property\PropertyListScope;
use App\Services\Property\PropertyOccupancy;
use App\Services\Property\PropertyPublication;
use App\Services\Property\PropertyRewriteModeration;
use App\Services\Property\PropertyStats30d;
use App\Services\Property\PropertyViewCounter;
use App\Services\Property\PublishReadiness;
use App\Services\Property\ResponsibleAgentAssigner;
use App\Services\Property\TitulaireALaSaisie;
use App\Support\Http\ParametreUnique;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;

class PropertyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        // TCK-595 (§4) — ce que `PropertyResource` lit pour une ligne : la photo principale (`media`) et
        // l'avatar du propriétaire. TCK-603 — `PrimaryPropertyContact::eagerLoads()` : la liste rend
        // l'agent responsable (`primary_contact`) à côté du propriétaire, sans une requête d'avatar par
        // ligne. `is_agent` se juge par l'amorce de la page (plus bas), jamais par une requête par ligne.
        // TCK-2637 — la portée (biens visibles, archives exclues) vit dans `PropertyListScope`, que
        // `portfolio-summary` compte à l'identique.
        $base = PropertyListScope::of($request)->with([
            'address',
            'media',
            'owner.media',
            ...PrimaryPropertyContact::eagerLoads(),
        ]);

        // TCK-662 (P01.01) — `defaultSortsWithRelevance()` doit être évalué APRÈS `buildQuery()`,
        // qui interroge Meilisearch : sans recherche, ou avec un `sort=` explicite, rien ne change.
        $query = Property::buildQuery($base, $request);

        $paginator = $query
            ->defaultSorts(...Property::defaultSortsWithRelevance('-created_at'))
            ->paginate();

        // TCK-603 (ADR-0059 §6, verif-603 m4) — `agency_id` demandé, chaque ligne rend `primary_contact`
        // et le bloc `agency` (que `is_agent` charge) : sans ce préchargement, six requêtes par bien.
        $biens = $paginator->getCollection();
        if ($biens->isNotEmpty() && array_key_exists('agency_id', $biens->first()->getAttributes())) {
            $biens->loadMissing(['agency' => fn ($q) => $q->with('media')->withAvg(
                ['reviews as '.PropertyResource::AGENCY_RATING => fn ($r) => $r->where('is_approved', true)],
                'rating',
            )]);
        }

        // TCK-3982 — « gardé par l'agence » se lit sur chaque ligne (contact, boost, fiche du bailleur) : une requête par page.
        BailleurDuBien::chargerLaMarque($biens);

        $this->primeOnlineAndOccupancy($biens, $request);

        // TCK-2638 (lot B2, vérification adverse d1) — l'appelant est amorcé avec les titulaires : la fin
        // d'un boost (`sponsored_until`) se juge sur SON appartenance au personnel de l'agence de chaque
        // ligne, en mémoire plutôt qu'une requête par bien.
        return $this->paginated($paginator, MembershipCapabilityResolver::primed(
            $biens->flatMap(fn (Property $p) => [$p->getAttributes()['user_id'] ?? null, ...$p->collaborators->pluck('user_id')])
                ->push($request->user()?->id),
            $biens->map(fn (Property $p) => $p->getAttributes()['agency_id'] ?? null),
            fn () => PropertyResource::collection($paginator)->toArray($request),
        ));
    }

    public function store(StorePropertyRequest $request): JsonResponse
    {
        $data = $request->validated();

        // Jamais nulle : `PropertyPolicy::create` refuse l'auteur qui n'a pas d'agence (ADR-0157).
        $agencyId = (int) $request->user()->agency_id;
        $data['agency_id'] = $agencyId;

        app(QuotaResolver::class)->assertCanCreateActiveListing($agencyId);

        // TCK-587 (ADR-0031 §2) — un bailleur sans `properties.create` PROPOSE un bien à son
        // agence : brouillon privé imposé, quel que soit le corps ; la publication reste au
        // personnel tenant `properties.publish`.
        $isProposal = $request->user()->can('createsProposal', Property::class);
        if ($isProposal) {
            $data['status'] = PropertyStatus::Draft->value;
            $data['visibility'] = PropertyVisibility::Private->value;
        }

        // TCK-997 (P15.06, P50.01, P50.03 ; ADR-0036, amendement du 2026-10-19) — le titulaire se
        // fixe ICI, une fois : le bailleur désigné, sinon celui du parent, sinon l'auteur. Jugé
        // avant toute écriture : un refus (422) ne crée rien.
        $titulaires = app(TitulaireALaSaisie::class);
        $titulaire = $titulaires->resoudre(
            $request->user(),
            $agencyId,
            $data['owner_id'] ?? null,
            $request->parentDemande(),
            $isProposal,
        );
        // TCK-3982 (P342.01) — au nom d'un auteur aussi bailleur, sans « à moi » (`owner_id`), il est à l'agence.
        $data['held_by_agency'] = $titulaires->gardeParLAgence(
            $request->user(),
            $agencyId,
            $titulaire,
            ($data['owner_id'] ?? null) !== null || $isProposal,
            $request->parentDemande(),
        );
        // TCK-1000 (Q2) — le bailleur invité : le bien reste au nom de l'auteur jusqu'à l'acceptation.
        $data['pending_owner_profile_id'] = $titulaires->bailleurEnAttente(
            $agencyId,
            $data['pending_owner_profile_id'] ?? null,
            $request->parentDemande(),
            $isProposal,
        );
        unset($data['owner_id']);

        // TCK-633 (lot C) — créer un bien DIRECTEMENT public est une publication : le créateur en
        // est le contact (aucun collaborateur n'existe encore). Jugé AVANT la transaction : un
        // refus ne doit pas passer par le `catch` qui journalise les échecs de création.
        $publieALaCreation = ! $isProposal && ($data['visibility'] ?? null) === PropertyVisibility::Public->value;
        if ($publieALaCreation) {
            app(PublishReadiness::class)->ensure($request->user(), $request->user(), $request->boolean('accept_terms'));
        }

        try {
            $auteur = (int) $request->user()->id;
            $property = DB::transaction(function () use ($data, $titulaire, $titulaires, $auteur, $isProposal) {
                $property = Property::create(array_merge($data, [
                    'user_id' => $titulaire,
                    'status' => $data['status'] ?? PropertyStatus::Draft->value,
                    'visibility' => $data['visibility'] ?? PropertyVisibility::Private->value,
                ]));

                // TCK-2753 (r1) — un bien qui naît au nom d'un bailleur (désigné, celui du parent, ou
                // l'auteur d'une proposition) : le bailleur est rejugé sous verrou APRÈS l'insertion,
                // contre un départ concurrent ({@see TitulaireALaSaisie::exigerActifSousVerrou()}).
                if ($titulaire !== $auteur || $isProposal) {
                    $titulaires->exigerActifSousVerrou($titulaire, (int) $property->agency_id);
                }

                if (! empty($data['address'])) {
                    $property->address()->create($data['address']);
                }

                return $property;
            });

            // P122.01, P122.02 (TCK-1262) — l'observateur de Scout a indexé le bien à son `save()`,
            // AVANT l'adresse : sous `SCOUT_AFTER_COMMIT=false`, le document gardait l'adresse
            // d'avant, ou aucune. Réindexé après la transaction, adresse rechargée.
            if (! empty($data['address'])) {
                $property->load('address')->reindexer();
            }

            if ($publieALaCreation) {
                app(PublishReadiness::class)->recordTerms($request->user(), $request->boolean('accept_terms'));
            }

            if ($isProposal) {
                $this->notifyAgencyAdminsOfProposal($property);
            }

            $titulaires->annoncer($property, $request->user(), isset($request->validated()['owner_id']) ? 'owner_id' : 'parent');

            return $this->json(
                ['data' => PropertyResource::make($property->load('address'))->resolve($request)],
                201
            );
        } catch (\Throwable $e) {
            // TCK-2753 (r1) — un refus rendu sous verrou (422 codé) n'est pas un échec de création.
            if ($e instanceof ApiError) {
                throw $e;
            }
            // TCK-601 (ADR-0044 §2) — ni la saisie (`$request->all()`), ni le message, qui la
            // recopie pour une erreur SQL : les CLÉS de la saisie et la forme sûre de l'exception.
            Log::error('[PropertyController::store] Failed to create property', [
                'user_id' => $request->user()?->id,
                'payload_keys' => array_keys($request->all()),
            ] + SafeExceptionContext::of($e));
            throw $e;
        }
    }

    public function show(Request $request, Property $property): JsonResponse
    {
        $this->authorize('view', $property);

        if ($request->boolean('raw')) {
            $firstMedia = $property->getFirstMedia('photos');
            if ($firstMedia !== null) {
                Gate::authorize('viewRaw', $firstMedia);
            }
        }

        // P257.03 (ADR-0139) — la fiche porte toujours les gestes de son lecteur, policy et état compris.
        $property->setGestes(app(GestesDuBien::class)->pour($request->user(), $property));

        // TCK-4064 (P364.05) — la page publique s'ouvre-t-elle ? La boîte des demandes n'y mène pas sinon.
        app(EtatPublicDuBien::class)->marquer([$property]);

        // TCK-2637 — `include=online` et `include=occupancy` se lisent à la main : la fiche ne passe
        // pas par `buildQuery()`. Ni l'un ni l'autre n'est servi sans être demandé.
        $includes = $this->requestedIncludes($request);
        if (in_array('online', $includes, true)) {
            $property->markOnline($property->isOnline());
        }
        // TCK-2678 — le motif d'un bien hors ligne, au seul personnel de son agence et à son bailleur
        // (`MotifsHorsLigne`) ; jamais aux routes publiques.
        if (in_array('offlineReasons', $includes, true)) {
            $motifs = app(MotifsHorsLigne::class)->pour($request->user(), [(int) $property->getKey()]);
            if (isset($motifs[(int) $property->getKey()])) {
                $property->markOfflineReasons($motifs[(int) $property->getKey()]);
            }
        }
        if (in_array('occupancy', $includes, true)) {
            app(PropertyOccupancy::class)->attach(collect([$property]), $request->user());
        }

        // TCK-2906 — les interventions du bien que le lecteur lit (`include=maintenanceSummary`) : total, ouvertes,
        // la dernière ouverte. Même portée que `GET /api/maintenance-requests`.
        $interventions = in_array('maintenanceSummary', $includes, true)
            ? MaintenanceSummary::byProperty($request->user(), [(int) $property->getKey()])[(int) $property->getKey()]
            : null;

        return $this->json([
            'data' => PropertyResource::make($property->load(['address', 'media', ...PrimaryPropertyContact::eagerLoads()]))
                ->avecResumeDesInterventions($interventions)
                ->resolve($request),
        ]);
    }

    /**
     * TCK-2637 — `is_online` (`include=online`) et le bloc `occupancy` (`include=occupancy`), posés
     * pour la page entière : une requête pour l'un, un nombre constant pour l'autre.
     *
     * @param  Collection<int, Property>  $biens
     */
    private function primeOnlineAndOccupancy(Collection $biens, Request $request): void
    {
        if ($biens->isEmpty()) {
            return;
        }

        $includes = $this->requestedIncludes($request);
        if (in_array('online', $includes, true)) {
            $online = array_flip(Property::onlineAmong($biens->map(fn (Property $p) => (int) $p->getKey())->all()));
            $biens->each(fn (Property $p) => $p->markOnline(isset($online[(int) $p->getKey()])));
        }

        // TCK-2678 — une ligne que l'appelant ne lit pas en personnel ni en bailleur ne porte pas la clé.
        if (in_array('offlineReasons', $includes, true)) {
            $motifs = app(MotifsHorsLigne::class)->pour($request->user(), $biens->map(fn (Property $p) => (int) $p->getKey())->all());
            $biens->each(function (Property $p) use ($motifs) {
                if (isset($motifs[(int) $p->getKey()])) {
                    $p->markOfflineReasons($motifs[(int) $p->getKey()]);
                }
            });
        }

        if (in_array('occupancy', $includes, true)) {
            app(PropertyOccupancy::class)->attach($biens, $request->user());
        }

        // TCK-2905 (ADR-0117 § 4) — vues, contacts et visites des 30 derniers jours : trois agrégats pour la page.
        if (in_array('stats30d', $includes, true)) {
            $stats = app(PropertyStats30d::class)->for($biens->map(fn (Property $p) => (int) $p->getKey())->values()->all());
            $biens->each(fn (Property $p) => $p->setStats30d($stats[(int) $p->getKey()]));
        }

        // P257.03 (ADR-0139 § 5) — les gestes du lecteur sur chaque ligne, jugés pour la page.
        if (in_array('abilities', $includes, true)) {
            $gestes = app(GestesDuBien::class)->pourLaPage($request->user(), $biens->map(fn (Property $p) => (int) $p->getKey())->values()->all());
            $biens->each(fn (Property $p) => $p->setGestes($gestes[(int) $p->getKey()]));
        }
    }

    /** @return list<string> */
    private function requestedIncludes(Request $request): array
    {
        $raw = ParametreUnique::chaine($request, 'include');

        return $raw === null ? [] : array_map('trim', explode(',', $raw));
    }

    public function update(UpdatePropertyRequest $request, Property $property): JsonResponse
    {
        $this->authorize('update', $property);

        $data = $request->validated();

        // TCK-633 (lot C) — passer un bien hors ligne à `public` par le corps est une publication ;
        // remettre un statut affichable sur un bien publié puis retiré par son statut aussi.
        $readiness = app(PublishReadiness::class);
        $visibiliteDemandee = isset($data['visibility']) ? PropertyVisibility::from($data['visibility']) : null;
        // Seul un PASSAGE à `public` compte : un client qui renvoie `visibility=public` sur un bien
        // déjà public ne change rien à sa mise en ligne (seul `publish()` pose `published_at`). Ce
        // qui la rouvre sur un bien retiré par son statut, c'est le statut — la branche suivante.
        // (Le formulaire d'édition n'envoie pas `visibility` : `PropertyUpdatePayload` n'en a pas.)
        // P147.03 (TCK-1429) — ce passage est une PUBLICATION : `publish()` le fait, comme pour
        // `PUT …/visibility` (refus d'un bien vendu ou loué, quota, `published_at`). Le `PATCH`
        // écrivait `visibility=public` seul : un bien `sold` public, ou « public » hors catalogue.
        // P147.02 (TCK-1431) — archiver l'emporte : le bien archivé est privé.
        $archive = ($data['status'] ?? null) === PropertyStatus::Archived->value;
        $passeAPublic = ! $archive
            && $visibiliteDemandee === PropertyVisibility::Public && $property->visibility !== PropertyVisibility::Public;
        if ($passeAPublic) {
            unset($data['visibility']);
        }
        $rendPublic = ! $passeAPublic
            && isset($data['status']) && $readiness->statusPutsOnline($property, PropertyStatus::from($data['status']), $visibiliteDemandee);
        if ($rendPublic) {
            $readiness->ensureForProperty($property, $request->user(), $request->boolean('accept_terms'));
        }

        // TCK-086 — re-parenting requires update rights on the candidate parent.
        if (array_key_exists('parent_id', $data)) {
            $newParent = $data['parent_id'] !== null ? Property::find($data['parent_id']) : null;
            abort_unless(
                Gate::forUser($request->user())->allows('updateParent', [$property, $newParent]),
                403
            );

            // TCK-997 (Q3, Q4 ; ADR-0036, amendement du 2026-10-19) — le rattachement ne réécrit
            // jamais `user_id` : sous le bien d'un bailleur, le lot doit déjà être à ce bailleur.
            abort_code_if(
                $newParent !== null && TitulaireALaSaisie::tenuParUnBailleur($newParent)
                    && ((int) $newParent->user_id !== (int) $property->user_id || BailleurDuBien::gardeParLAgence($property)),
                422,
                'property.parent_owner_mismatch',
            );
        }

        // P147.02 (TCK-1431) — un statut écrit à la main écrit ce qu'écrit `PUT …/status`.
        if (isset($data['status'])) {
            $data = array_merge($data, app(PropertyPublication::class)->statusAttributes($property, PropertyStatus::from($data['status'])));
        }

        DB::transaction(function () use ($data, $property, $passeAPublic, $archive, $request) {
            if ($archive) {
                $this->refuserDArchiverSousVerrou($property);
            }
            $addressData = $data['address'] ?? null;
            unset($data['address']);

            $property->fill($data)->save();

            if ($addressData !== null) {
                $adresse = $property->address;
                if ($adresse) {
                    $adresse->update($addressData);
                } else {
                    $adresse = $property->address()->create($addressData);
                }

                // TCK-611 (ADR-0043, amendement du 2026-11-16) — l'adresse est affichée (`location`) :
                // la changer réellement est une réécriture, qui repasse par la file de l'agence.
                if ($adresse->wasRecentlyCreated || array_diff(array_keys($adresse->getChanges()), ['updated_at', 'created_at']) !== []) {
                    app(PropertyRewriteModeration::class)->afterOffColumnRewrite($property);
                }
            }

            // Dans la transaction : un refus de `publish()` annule le PATCH entier.
            if ($passeAPublic) {
                $this->publish($request, $property);
            }
        });

        // P122.01, P122.02 (TCK-1262) — l'observateur de Scout a indexé le bien à son `save()`,
        // AVANT l'adresse : sous `SCOUT_AFTER_COMMIT=false`, le document gardait l'adresse
        // d'avant, ou aucune. Réindexé après la transaction, adresse rechargée.
        if (($data['address'] ?? null) !== null) {
            $property->load('address')->reindexer();
        }

        if ($rendPublic) {
            $readiness->recordTerms($request->user(), $request->boolean('accept_terms'));
        }

        return $this->json([
            'data' => PropertyResource::make($property->refresh()->load('address'))->resolve($request),
        ]);
    }

    public function destroy(Request $request, Property $property): JsonResponse
    {
        $this->authorize('delete', $property);

        // P130.04 (TCK-1708) — même forme que le client et le garant sous bail ouvert ; la règle est celle
        // qu'`abilities.delete` lit (P257.03).
        // TCK-3255 — sous le verrou du bien, que prennent l'envoi d'un bail en signature et la confirmation d'une
        // réservation : aucun des deux ne naît entre la lecture et la suppression.
        DB::transaction(function () use ($property): void {
            Property::query()->whereKey($property->getKey())->lockForUpdate()->first(['id']);
            $refus = GestesDuBien::refusDeLaSuppression($property);
            abort_code_if($refus !== null, 422, (string) $refus);

            $property->delete();
        });

        return $this->json(['message' => 'deleted'], 204);
    }

    public function publish(Request $request, Property $property): JsonResponse
    {
        $this->authorize('publish', $property);
        $refus = GestesDuBien::refusDeLaPublication($property);
        abort_code_if($refus !== null, 422, (string) $refus);
        $readiness = app(PublishReadiness::class);
        $dejaEnLigne = $readiness->alreadyOnline($property);
        // TCK-3363 (P279.08, ADR-0125 § 5) — ce refus ne se lève pas sur place : dit avant les coordonnées, que la
        // personne compléterait pour rien, et avant la file, dont l'approbation le refuserait. L'observateur le garde
        // pour toute autre sauvegarde.
        abort_code_if(! $dejaEnLigne && $property->agency?->awaitsFirstVerification() === true, 422, 'agency.unverified_publication');
        // TCK-627 — publier une annonce qui n'occupait pas encore le quota (un brouillon) l'y fait
        // entrer : la borne se juge ici aussi. Elle n'était jugée qu'à la création, et un
        // brouillon créé sous la limite se publiait au-delà.
        if (! in_array($property->status, QuotaResolver::ACTIVE_LISTING_STATUSES, true)) {
            app(QuotaResolver::class)->assertCanCreateActiveListing($property->agency_id);
        }
        // TCK-633 (lot C, AC11) — après les droits, l'état et le quota ; avant toute écriture.
        $accepte = $request->boolean('accept_terms');
        if (! $dejaEnLigne) {
            $readiness->ensureForProperty($property, $request->user(), $accepte);
        }
        $property->update([
            // TCK-4063 (P363.01) — publier un bien archivé l'en sort : `archived_at` s'efface comme par `PUT …/status`.
            ...app(PropertyPublication::class)->statusAttributes($property, PropertyStatus::Available),
            'visibility' => PropertyVisibility::Public,
            'published_at' => now(),
        ]);
        if (! $dejaEnLigne) {
            $readiness->recordTerms($request->user(), $accepte);
        }

        return $this->json([
            'data' => PropertyResource::make($property->refresh()->load('address'))->resolve($request),
        ]);
    }

    public function unpublish(Request $request, Property $property): JsonResponse
    {
        $this->authorize('publish', $property);
        // TCK-591 (verif-591 M3) — la règle et l'écriture partagées avec `bulk-visibility`.
        $publication = app(PropertyPublication::class);
        abort_code_unless($publication->canUnpublish($property), 422, 'property.cannot_unpublish');
        $property->update($publication->unpublishedAttributes());

        return $this->json([
            'data' => PropertyResource::make($property->refresh()->load('address'))->resolve($request),
        ]);
    }

    public function updateStatus(UpdateStatusPropertyRequest $request, Property $property): JsonResponse
    {

        $data = $request->validated();

        $status = PropertyStatus::from($data['status']);

        // TCK-633 (lot C, vérification adverse S2) — rendre un statut affichable à un bien publié
        // puis retiré par son statut le remet en ligne : c'est une publication, gardée comme
        // `publish`, avant toute écriture.
        $readiness = app(PublishReadiness::class);
        $accepte = $request->boolean('accept_terms');
        $remetEnLigne = $readiness->statusPutsOnline($property, $status);
        if ($remetEnLigne) {
            $readiness->ensureForProperty($property, $request->user(), $accepte);
        }

        // TCK-591 (verif-591 M3) — l'écriture d'archivage partagée avec `bulk-archive` ; P147.02
        // (TCK-1431) — et avec le `PATCH` du bien.
        DB::transaction(function () use ($property, $status): void {
            if ($status === PropertyStatus::Archived) {
                $this->refuserDArchiverSousVerrou($property);
            }
            $property->update(app(PropertyPublication::class)->statusAttributes($property, $status));
        });
        if ($remetEnLigne) {
            $readiness->recordTerms($request->user(), $accepte);
        }

        // TCK-4063 (P363.02) — un bien sorti d'archive est « Disponible » mais privé : la réponse dit s'il est en ligne.
        $property->refresh()->load('address')->markOnline($property->isOnline());

        return $this->json(['data' => PropertyResource::make($property)->resolve($request)]);
    }

    /** TCK-3771 (P327.02) — le verrou du bien, que l'activation d'un bail prend aussi, puis le refus. */
    private function refuserDArchiverSousVerrou(Property $property): void
    {
        Property::query()->whereKey($property->getKey())->lockForUpdate()->first();
        GestesDuBien::refuserDArchiver($property);
    }

    public function updateVisibility(UpdateVisibilityPropertyRequest $request, Property $property): JsonResponse
    {

        $data = $request->validated();

        $visibility = PropertyVisibility::from($data['visibility']);
        if ($visibility === PropertyVisibility::Public) {
            return $this->publish($request, $property);
        }

        return $this->unpublish($request, $property);
    }

    /**
     * TCK-603 (ADR-0036, ADR-0059) — « Changer l'agent responsable » : la cible devient le
     * collaborateur `agent` principal du bien ; `properties.user_id`, le PROPRIÉTAIRE, n'est jamais
     * réécrit. La règle de cible (personnel actif de l'agence du bien, TCK-587) et la désignation
     * vivent dans {@see ResponsibleAgentAssigner}, que le lot et la passation appellent aussi.
     */
    public function assignAgent(AssignAgentPropertyRequest $request, Property $property, ResponsibleAgentAssigner $assigner): JsonResponse
    {
        $assigner->assign($property, User::findOrFail($request->validated('user_id')), $request->user());

        return $this->json([
            'data' => PropertyResource::make($property->refresh()->load(['address', ...PrimaryPropertyContact::eagerLoads()]))->resolve($request),
        ]);
    }

    /**
     * TCK-587 — chaque admin ACTIF de l'agence reçoit la proposition ; un admin suspendu n'a plus
     * rien à y relire.
     */
    private function notifyAgencyAdminsOfProposal(Property $property): void
    {
        // TCK-1318 — la liste unique : profil actif et compte joignable.
        $admins = AdminsDeLAgence::destinataires((int) $property->agency_id);

        Notification::send($admins, new PropertyProposedNotification($property));
    }

    /**
     * TCK-598 (contrainte 3) — même service, même clé de déduplication que
     * `POST /public/properties/{slug}/view` : un visiteur compte une fois, quelle que soit la route.
     */
    public function recordView(Request $request, Property $property, PropertyViewCounter $compteur): JsonResponse
    {
        // TCK-618 (contrainte 4) — une vue ne se compte que sur un bien que l'appelant peut voir : en
        // ligne, ou lisible par lui. Sinon le MÊME 404 qu'un bien inconnu : ni compte, ni
        // `views_count` d'un bien privé lu, ni existence révélée.
        if (! $property->isOnline() && ! $request->user()->can('view', $property)) {
            throw (new ModelNotFoundException)->setModel(Property::class, [$property->getKey()]);
        }

        $compteur->record($property, (string) $request->ip());

        return $this->json(['data' => ['views_count' => $property->refresh()->views_count]]);
    }

    /**
     * TCK-074 — duplicate a property as a new draft.
     */
    public function duplicate(
        PropertyDuplicateRequest $request,
        Property $property,
        PropertyDuplicationService $service,
    ): JsonResponse {
        abort_unless($request->user()->can('duplicate', $property), 403);

        $clone = $service->duplicate(
            source: $property,
            actor: $request->user(),
            options: $request->only(['copy_media', 'copy_collaborators', 'title_suffix']),
        );

        return $this->json(
            ['data' => PropertyResource::make($clone->load('address'))->resolve($request)],
            201
        );
    }

    /**
     * TCK-074 — archive a batch of properties. Returns the per-id outcome.
     */
    public function bulkArchive(
        PropertyBulkArchiveRequest $request,
        PropertyBulkArchiveService $service,
    ): JsonResponse {
        // TCK-817 — l'entrée se juge dans `PropertyBulkArchiveRequest::authorize()` (`bulkUpdate`).
        $result = $service->archive(
            propertyIds: $request->input('property_ids'),
            actor: $request->user(),
            reason: $request->input('reason'),
        );

        return $this->json([
            'archived' => $result['archived'],
            'failed' => $result['failed'],
            'archived_ids' => $result['archived_ids'],
        ]);
    }

    /**
     * TCK-591 §7 — dépublier en lot : chaque ligne sous `publish` et la règle de statut de
     * `unpublish` (`PropertyPublication`), motifs en codes, transaction sur le sous-ensemble autorisé.
     */
    public function bulkVisibility(
        PropertyBulkVisibilityRequest $request,
        PropertyBulkVisibilityService $service,
    ): JsonResponse {
        return $this->json($service->apply(
            $request->input('property_ids'),
            PropertyVisibility::from($request->input('visibility')),
            $request->user(),
        ));
    }

    /**
     * TCK-603 (ADR-0059 §2) — changer l'agent responsable d'un lot : chaque ligne sous `update` et
     * {@see ResponsibleAgentAssigner} (la règle et la désignation de l'unitaire), motifs en codes,
     * une transaction, un point de sauvegarde par bien.
     */
    public function bulkAssign(
        PropertyBulkAssignRequest $request,
        PropertyBulkAssignService $service,
    ): JsonResponse {
        // TCK-817 — la cible se résout dans le service, parmi les membres de l'agence active :
        // `User::findOrFail()` et `exists:users,id` disaient quels comptes existent.
        return $this->json($service->assign(
            $request->input('property_ids'),
            $request->integer('user_id'),
            $request->user(),
        ));
    }
}
