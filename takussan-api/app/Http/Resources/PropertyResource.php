<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\Enums\ModerationReasonCode;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyPriceHistory;
use App\Models\Review;
use App\Models\Tag;
use App\Models\User;
use App\Policies\OwnerProfilePolicy;
use App\Services\Maintenance\MaintenanceSummary;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Media\PublicPhotoUrl;
use App\Services\Media\WatermarkRequirement;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Places\SlugPublicDeLieu;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\CoutDEntree;
use App\Services\Property\GestesDuBien;
use App\Services\Property\HeuresDuSejour;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Property\PropertyContactNumbers;
use App\Services\Property\TitulaireALaSaisie;
use App\Support\MemoDeLecture;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class PropertyResource extends BaseResource
{
    /** La moyenne des avis approuvés de l'agence, quand l'appelant l'a préchargée (`withAvg`). */
    public const AGENCY_RATING = 'approved_reviews_avg_rating';

    /** @var array{contact: ?User, principal: mixed, source: ?string}|null */
    private ?array $contactResolu = null;

    private ?bool $watermarkRequired = null;

    /**
     * TCK-2906 — `maintenance_summary` de la fiche (`include=maintenanceSummary`), posé par
     * `PropertyController::show` seul ; `null` : non demandé, rien n'est émis.
     *
     * @var array{total: int, open: int, latest_open: array<string, mixed>|null}|null
     */
    private ?array $maintenanceSummary = null;

    /**
     * TCK-2964 (ADR-0128 § 3) — la carte du fil ({@see ObjetsDesMessages}) rend `abilities` comme la
     * fiche, sur la route des messages : le geste de la carte se lit dans la projection.
     */
    private bool $gestes = false;

    public function avecGestes(): static
    {
        $this->gestes = true;

        return $this;
    }

    /**
     * TCK-2906 — le résumé des interventions du bien, à la portée du lecteur
     * ({@see MaintenanceSummary}).
     *
     * @param  array{total: int, open: int, latest_open: array<string, mixed>|null}|null  $summary
     */
    public function avecResumeDesInterventions(?array $summary): static
    {
        $this->maintenanceSummary = $summary;

        return $this;
    }

    /**
     * TCK-539 (R2) — toute liste de biens décide du filigrane en UNE requête au plus, sans
     * charger `agency` : un bloc `agency` n'apparaît jamais dans un élément de liste pour cette
     * raison-là (`WatermarkRequirement`). Les quinze listes passent par ici.
     */
    public static function collection($resource)
    {
        WatermarkRequirement::attach($resource);

        return parent::collection($resource);
    }

    public function toArray(Request $request): array
    {
        $isDetail = $request->routeIs('public.properties.show')
            || $request->routeIs('properties.show')
            || $request->routeIs('public.properties.compare');
        // TCK-598 (contraintes 1 et 2, ADR-0052 §1) — sur une route `public.*`, le corps ne
        // dépend PAS de l'appelant. `ResolveActiveProfile` propage un porteur Bearer au garde par
        // défaut sur tout `api/*` (TCK-179) : sans cette règle, le jeton du propriétaire ajoutait
        // les champs de modération, l'e-mail des collaborateurs et l'original signé des photos —
        // et la fiche ne pouvait pas entrer dans un cache partagé.
        $surfacePublique = $request->routeIs('public.*');
        $appelantConnu = $request->user() !== null && ! $surfacePublique;
        $gestesDuBien = $this->resource instanceof Property ? $this->resource->gestes() : null;
        // TCK-603 — la liste pro et la réponse de « Changer l'agent responsable » rendent le contact
        // principal à côté de `owner`, seulement si `agency_id` et `user_id` sont chargés : sans eux, la
        // règle jugerait un bien d'agence comme celui d'un particulier.
        $contactRendu = $isDetail || ($request->routeIs('properties.index', 'properties.assigned-agent.update')
            && array_key_exists('agency_id', $this->resource->getAttributes())
            && array_key_exists('user_id', $this->resource->getAttributes()));
        $address = $this->resource->relationLoaded('address') ? $this->resource->address : null;

        return [
            // TCK-336 — `whenHas`, et surtout PAS un accès nu, sur TOUTE clé adossée à une
            // COLONNE. Ces endpoints passent par `Property::buildQuery()`, donc par
            // `fields[properties]=…` de spatie, qui restreint le SELECT — y compris celui
            // d'un `include=property` imbriqué (mesuré : une Booking incluse avec
            // `fields[properties]=id,title,slug,price,currency` rend un modèle à 5 colonnes).
            // Un accès nu sur une colonne non sélectionnée ne rend pas « inconnu » : Eloquent
            // rend `null`, et les casts d'ici transformaient ce `null` en VALEUR MESUREE —
            // `price => 0`, `furnished => false`, `featured => false`, `views_count => 0`,
            // `favorites_count => 0`. Un bien à 0 F CFA, non meublé, jamais consulté : six
            // affirmations sur des colonnes dont la requête n'a rien lu.
            //
            // `whenHas` teste `array_key_exists(...getAttributes())` : une colonne
            // SELECTIONNEE qui vaut `null` reste donc émise à `null` — la distinction porte sur
            // « lue ou pas », jamais sur « nulle ou pas ». Même règle que
            // `UserResource::has_usable_password` (TCK-272) et que
            // `PaymentGatewayService::amountDue()` (ardoise D-51).
            //
            // ⚠ Les clés DÉRIVÉES restent inconditionnelles, et ce n'est pas un oubli :
            // `location`, `main_photo_url`, `photos`, `tags`,
            // `media_extra`, `average_rating`, `reviews_count`, `price_history`
            // et les relations d'`include=` ne sont PAS des colonnes — elles ne peuvent pas
            // figurer dans `fields[properties]` (spatie rend 400 `InvalidFieldQuery`) et donc
            // aucun appelant ne peut les demander. Les gager sur `fields[]` les ferait
            // disparaître chez des appelants qui les affichent. L'arbitrage est posé dans
            // ADR-0021.
            //
            // *Une clé absente se remarque ; une clé fausse se croit.*
            'id' => $this->whenHas('id'),
            'reference_number' => $this->whenHas('reference_number'),
            'title' => $this->whenHas('title'),
            'slug' => $this->whenHas('slug'),
            'price' => $this->whenHas('price', fn ($valeur) => (float) $valeur),
            'currency' => $this->whenHas('currency', fn ($valeur) => $valeur?->value),
            // TCK-351 (décision du porteur, 2026-11-16, option a) — les CODES seuls, jamais leur
            // libellé : le front possède le texte affiché (principe n° 5) et rend `type`,
            // `contract_type`, `rent_period`, `status`, `title_type` et `condition` par
            // `property.{types,contractTypes,rentPeriods,status,titleTypes,conditions}` de next-intl.
            // Les six `*_label` émis ici jusqu'alors divergeaient de ce dictionnaire sur 44 valeurs
            // (`pending` : « Réservé » sur la fiche, « En attente » sur la carte). Ne pas les rétablir :
            // `property-labels.parity.test.ts` côté front rougit sur toute lecture de l'un d'eux.
            'type' => $this->whenHas('type', fn ($valeur) => $valeur?->value),
            'contract_type' => $this->whenHas('contract_type', fn ($valeur) => $valeur?->value),
            'rent_period' => $this->whenHas('rent_period', fn ($valeur) => $valeur?->value),
            'status' => $this->whenHas('status', fn ($valeur) => $valeur?->value),
            'visibility' => $this->whenHas('visibility', fn ($valeur) => $valeur?->value),
            // TCK-2637 (ADR-0097 § 1) — « en ligne » et l'occupation, posés pour la page par le
            // contrôleur (`include=online`, `include=occupancy`) : rien sinon.
            ...($this->resource instanceof Property && $this->resource->onlineFlag() !== null
                ? ['is_online' => $this->resource->onlineFlag()] : []),
            // TCK-4064 (P364.02) — la page publique s'ouvre-t-elle ? Posé pour les écrans qui y mènent (`EtatPublicDuBien::marquer()`).
            ...($this->resource instanceof Property && $this->resource->publicPageFlag() !== null
                ? ['has_public_page' => $this->resource->publicPageFlag()] : []),
            // TCK-2678 (ADR-0097 § 5) — les codes de motif d'un bien hors ligne (`include=offlineReasons`),
            // posés par le seul `PropertyController` : ni une route publique ni un lecteur imbriqué ne les pose.
            ...($this->resource instanceof Property && $this->resource->offlineReasonsFlag() !== null
                ? ['offline_reasons' => $this->resource->offlineReasonsFlag()] : []),
            ...($this->resource instanceof Property && $this->resource->occupancyBlock() !== null
                ? ['occupancy' => $this->buildOccupancy($this->resource->occupancyBlock())] : []),
            // TCK-2905 (ADR-0117 § 4) — vues, contacts et visites des 30 derniers jours (`include=stats30d`),
            // posés par le seul `PropertyController::index` : ni une route publique ni un lecteur imbriqué.
            ...($this->resource instanceof Property && $this->resource->stats30d() !== null
                ? ['stats_30d' => $this->resource->stats30d()] : []),
            // TCK-2906 — les interventions du bien que le lecteur lit (`include=maintenanceSummary`, fiche seule).
            ...($this->maintenanceSummary !== null ? ['maintenance_summary' => $this->maintenanceSummary] : []),
            'title_type' => $this->whenHas('title_type', fn ($valeur) => $valeur?->value),
            'condition' => $this->whenHas('condition', fn ($valeur) => $valeur?->value),
            'location' => $this->buildLocation($address, $request->routeIs('public.properties.show')),
            'bedrooms' => $this->whenHas('bedrooms'),
            'bathrooms' => $this->whenHas('bathrooms'),
            'area' => $this->whenHas('area'),
            'floor_number' => $this->whenHas('floor_number'),
            'total_floors' => $this->whenHas('total_floors'),
            'year_built' => $this->whenHas('year_built'),
            'parking_spaces' => $this->whenHas('parking_spaces'),
            'available_from' => $this->whenHas('available_from', fn ($valeur) => $this->calendarDate($valeur)),
            // TCK-2892 — `HH:MM`, `null` quand le bien ne les dit pas (le front affiche 14:00 / 11:00).
            'check_in_from' => $this->whenHas('check_in_from', fn ($valeur) => HeuresDuSejour::lue($valeur)),
            'check_out_before' => $this->whenHas('check_out_before', fn ($valeur) => HeuresDuSejour::lue($valeur)),
            'furnished' => $this->whenHas('furnished', fn ($valeur) => (bool) $valeur),
            'featured' => $this->whenHas('featured', fn ($valeur) => (bool) $valeur),
            // TCK-633 lot F (ADR-0061 §5) — le badge acheté (« Urgent », « Baisse de prix »), projeté
            // par `BoostLifecycle` ; nul sans badge actif.
            'badge' => $this->whenHas('badge', fn ($valeur) => $valeur?->value),
            'badge_until' => $this->whenHas('badge_until', fn ($valeur) => $this->iso($valeur)),
            // TCK-2638 (lot B2) — la pastille « Boostée » de la liste pro : la mise en avant payée, projetée
            // par `BoostLifecycle` (décision du porteur : en cours = `sponsored_until` > maintenant, jugé
            // par l'écran). Hors surface publique : la fin d'un boost n'est pas une donnée du catalogue.
            // Vérification adverse (d1) — sur la liste et la fiche pro SEULES, et au SEUL personnel de
            // l'agence du bien et à son bailleur : le bien imbriqué d'un bail (`/api/leases?include=property`)
            // ou d'une réservation (`/api/bookings?include=property`) est chargé avec toutes ses colonnes,
            // et son locataire ou son candidat n'a pas à lire ce que l'agence a payé. La route d'abord :
            // ailleurs, aucun jugement, donc aucune requête par ligne (`LeaseIndexQueryCountTest`).
            'sponsored_until' => $this->when(
                $appelantConnu
                    && $request->routeIs('properties.index', 'properties.show')
                    && array_key_exists('sponsored_until', $this->resource->getAttributes())
                    && $this->leBoostSeLitPar($request->user()),
                fn () => $this->iso($this->resource->sponsored_until),
            ),
            // ⚠ `views_count` / `favorites_count` restent dans la FORME LISTE, et c'est mesuré :
            // `DASHBOARD_PROPERTY_FIELDS` (`takussan-web/src/lib/queries/properties-server.ts`)
            // les demande explicitement, et `PropertyList.tsx` les rend dans chaque ligne du
            // tableau de bord agent (lignes 267/272 en carte, 405/409 en tableau). Les passer
            // derrière `$isDetail` viderait cette colonne sans erreur TypeScript ni test rouge.
            'views_count' => $this->whenHas('views_count', fn ($valeur) => (int) ($valeur ?? 0)),
            'favorites_count' => $this->whenHas('favorites_count', fn ($valeur) => (int) ($valeur ?? 0)),
            'average_rating' => $this->when($isDetail, fn () => $this->computeAverageRating()),
            'reviews_count' => $this->when($isDetail, fn () => $this->computeReviewsCount()),
            'main_photo_url' => ($m = $this->getFirstMedia('photos')) ? $this->urlFor($m, 'preview') : null,
            'description' => $this->when($isDetail, fn () => $this->whenHas('description')),
            'photos' => $this->when(
                $isDetail,
                // TCK-539 — une photo sans AUCUNE conversion produite n'a rien à montrer : elle
                // sort de la liste plutôt que d'y entrer avec `full: null`. La galerie publique
                // passe `photo.full` tel quel à `next/image` (`PropertyGalleryMosaic`,
                // `PropertyMobileGallery`), qui refuse un `src` nul. Elle y revient dès que
                // `thumbnail` existe ET, si le bien l'exige, est filigranée (D3) — donc au
                // passage de `worker-media`.
                //
                // `setRelation('model')` : `viewRaw` lit `$media->model`, on le lui donne plutôt
                // qu'une requête par photo.
                fn () => $this->getMedia('photos')->values()
                    ->each(fn (Media $media) => $media->setRelation('model', $this->resource))
                    ->map(fn (Media $media, int $index) => [
                        'id' => $media->id,
                        'thumbnail' => $this->urlFor($media, 'thumbnail'),
                        'preview' => $this->urlFor($media, 'preview'),
                        'full' => $this->urlFor($media, 'full'),
                        'original' => $this->originalUrlFor($media),
                        'order' => $media->order_column ?? ($index + 1),
                    ])->filter(fn (array $photo) => $photo['full'] !== null)->values()->all()
            ),
            // TCK-598 (V19) — la visite virtuelle a sa colonne, et sort au premier niveau.
            // `media_extra.virtual_tour_url` la REPREND pour la compatibilité : il lisait
            // `metadata.virtual_tour_url`, qu'aucune route n'écrivait. Il disparaît une fois le
            // front migré (« Pour la session » du ticket).
            'virtual_tour_url' => $this->when($isDetail, fn () => $this->whenHas('virtual_tour_url')),
            'media_extra' => $this->when($isDetail, fn () => [
                'videos' => $this->getMedia('videos')->map(fn (Media $m) => $m->getUrl())->values()->all(),
                'plans' => $this->getMedia('plans')->map(fn (Media $m) => $m->getUrl())->values()->all(),
                'virtual_tour_url' => $this->resource->getAttribute('virtual_tour_url'),
            ]),
            // TCK-598 (V9) — ce qu'il faut verser pour emménager, d'une location mensuelle
            // seulement ; `null` sinon, et `null` si rien n'est renseigné. Le calcul :
            // `CoutDEntree`.
            'entry_cost' => $this->when($isDetail, fn () => CoutDEntree::pour($this->resource)),
            'tags' => $this->when($isDetail, fn () => $this->resource->tags->map(fn (Tag $tag) => [
                'id' => $tag->id,
                'name' => $tag->name,
                'slug' => $tag->slug,
                'type' => $tag->type?->value,
                // TCK-633 — une proposition d'équipement s'affiche « en attente » dans le formulaire.
                'status' => $tag->status?->value,
                'icon' => $tag->icon,
                'color' => $tag->color,
            ])->values()->all()),
            'owner' => $this->when(
                $isDetail || $this->resource->relationLoaded('owner'),
                fn () => $this->buildOwner()
            ),
            // TCK-502 — **qui répond pour ce bien**, et non qui le possède. La carte de contact
            // de la fiche lisait `owner` et le message partait au collaborateur `agent` : l'écran
            // nommait Pape Cissé, le fil naissait chez Ousmane Ndiaye.
            //
            // ⚠ `owner` est CONSERVÉ tel quel, avec son sens de toujours — il porte la propriété,
            // et six surfaces le lisent pour ça (duplication, tableau de bord, politiques).
            // Redéfinir une clé existante aurait corrigé la fiche en cassant tout le reste en
            // silence. La clé neuve, elle, ne ment nulle part : là où elle manque, elle manque.
            //
            // TCK-603 (ADR-0036) — la liste pro et la réponse de « Changer l'agent responsable »
            // le rendent aussi, à côté de `owner` : l'écran distingue le propriétaire de l'agent
            // responsable. Seulement si `agency_id` et `user_id` sont chargés — sans eux, la règle
            // jugerait un bien d'agence comme celui d'un particulier.
            'primary_contact' => $this->when($contactRendu, fn () => $this->buildPrimaryContact()),
            // TCK-603 (ADR-0059 §6, verif-603 M2) — d'où vient ce contact : `designated`,
            // `invitation_order`, `owner` ou `null`. L'écran distingue l'agent responsable du
            // propriétaire par ce champ, jamais par `owner.id === primary_contact.id` — un agent qui a
            // saisi le bien et en est responsable a les deux. Jamais sur `public.*` : c'est une donnée
            // d'organisation de l'agence.
            'primary_contact_source' => $this->when(
                $contactRendu && ! $surfacePublique,
                fn () => $this->contactResolu()['source']
            ),
            // TCK-598 (B1) — JAMAIS sur une route `public.*`, quel que soit l'appelant : la part de
            // commission et le rôle d'un collaborateur sont des données d'agence. `show()` et
            // `compare()` chargent pourtant la relation, parce que `PrimaryPropertyContact` en a
            // besoin : c'est la sérialisation qui se conditionne, pas le chargement (le retirer
            // ferait un N+1 sans rien fermer). Qui peut la lire ailleurs relève de TCK-587.
            'collaborators' => $this->when(
                ! $surfacePublique && $this->resource->relationLoaded('collaborators'),
                fn () => $this->resource->collaborators->map(fn ($collaborator) => [
                    'id' => $collaborator->id,
                    'user_id' => $collaborator->user_id,
                    'role' => $collaborator->role?->value,
                    // TCK-504 — la marque d'agent principal (ADR-0053), telle qu'en base.
                    'is_primary' => (bool) $collaborator->is_primary,
                    // TCK-2364 (P241.03) — à qui fixe les parts seulement, comme la liste des
                    // collaborateurs : le bailleur du bien ne les lit plus.
                    'commission_share' => $this->when(
                        PropertyCollaboratorResource::partsLisibles($request, $this->resource),
                        fn () => $collaborator->commission_share !== null
                            ? (float) $collaborator->commission_share
                            : null,
                    ),
                    'user' => $collaborator->relationLoaded('user') && $collaborator->user
                        ? [
                            'id' => $collaborator->user->id,
                            // P235.02 (TCK-2369) — nom, puis `username`, puis « — » : jamais `''` ni `null` pour un compte sans nom.
                            'name' => $collaborator->user->nameWithoutContact(),
                            // Collaborator email is private team data — only surface it to
                            // authenticated viewers (agent dashboard), never on the public
                            // property page which eager-loads `collaborators.user`.
                            'email' => $appelantConnu ? $collaborator->user->email : null,
                        ]
                        : null,
                ])->values()->all()
            ),
            // TCK-999 (P15.06, Q5) — la fiche pro offre « Changer le titulaire » à qui le geste est
            // permis (`PropertyPolicy::transferOwner`) sur un bien que le personnel tient encore : la
            // même règle que l'API applique au geste (`PropertyOwnerTransfer::refus`, hors cible).
            // P257.03 (ADR-0139) — et les gestes du bien ({@see GestesDuBien}) que `PropertyController` a posés : avec
            // les deux premiers sur la fiche, seuls sur une ligne de liste (`include=abilities`), jamais sur la carte du fil.
            'abilities' => $this->when(
                // TCK-2964 — ou la carte du fil (`avecGestes()`), pour un lecteur connecté.
                ($isDetail || $this->gestes || $gestesDuBien !== null) && $appelantConnu,
                fn (): array => $this->droits(! $isDetail && ! $this->gestes ? $gestesDuBien : [
                    ...($gestesDuBien ?? []),
                    'transfer_owner' => $request->user()->can('transferOwner', $this->resource)
                        && ! TitulaireALaSaisie::tenuParUnBailleur($this->resource),
                    // TCK-2964 — « Demander une visite » : au lecteur qui lit le bien sans le gérer (ni
                    // personnel, ni bailleur — `PropertyPolicy::view` les retient), donc parce qu'il est
                    // publié. Ceux-là planifient, ils ne demandent pas (`StorePropertyVisitRequest`).
                    'request_visit' => ! $request->user()->can('view', $this->resource),
                ]),
            ),
            // TCK-1000 (P15.06, Q2) — « En attente de <nom> » : le bailleur invité pour qui le bien a
            // été saisi, lu par le personnel de l'agence du bien seulement (jamais un autre bailleur).
            'pending_owner' => $this->when(
                $isDetail && $appelantConnu && $this->resource->getAttribute('pending_owner_profile_id') !== null
                    && $this->lePersonnelLit($request->user()),
                fn (): ?array => ($profil = $this->resource->pendingOwnerProfile) !== null
                    ? ['profile_id' => (int) $profil->id, 'name' => $profil->display_name]
                    : null,
            ),
            // TCK-2639 — la fiche du bien mène à celle de son bailleur (`/app/owners/{id}`, TCK-2641) :
            // le profil de bailleur du titulaire dans l'agence du bien, rendu à qui la fiche du
            // bailleur s'ouvrirait (la règle même de `ShowOwnerProfileRequest`), nul pour tout autre.
            'owner_profile_id' => $this->when(
                $isDetail && $appelantConnu,
                fn (): ?int => $this->profilDuBailleurLisible($request->user()),
            ),
            'agency' => $this->when(
                $isDetail || $this->resource->relationLoaded('agency'),
                fn () => $this->buildAgency()
            ),
            'price_history' => $this->when($isDetail, fn () => $this->buildPriceHistory()),
            'published_at' => $this->whenHas('published_at', fn ($valeur) => $this->iso($valeur)),
            'created_at' => $this->whenHas('created_at', fn ($valeur) => $this->iso($valeur)),
            // TCK-098 — moderation fields, so the agent dashboard can render the
            // status banner without a second round-trip. TCK-335 — that dashboard
            // is rendered from an AUTHENTICATED session, so gating them on
            // `$request->user()` costs it nothing; the same key already masks a
            // collaborator's email above. Anonymous callers were carrying 4 keys
            // that are null by construction on any public property
            // (`PropertyModerationService::approve()` clears `rejection_reason`
            // and `rejected_at`; `rejected`/`pending_review` are in
            // `NON_PUBLIC_STATUSES`) — 8.5% of the search payload, and a needless
            // disclosure of the moderation machinery. Absent, not null: a missing
            // key gets noticed, a null one gets believed.
            //
            // TCK-598 — `$appelantConnu` et non plus `$request->user() !== null` : sur une route
            // `public.*`, ils ne sortent pour personne. Le tableau de bord les lit sur
            // `properties.show`, authentifiée.
            'rejection_reason' => $this->when(
                $appelantConnu,
                // TCK-4020 — sous le verrou de la plateforme, la précision de l'opérateur reste à la console.
                fn () => $this->whenHas('rejection_reason', fn ($valeur) => $this->resource instanceof Property && ! $request->user()->agitEnConsole()
                    ? $this->resource->motifDeRefusPourLAgence()
                    : $valeur),
            ),
            // TCK-4020 — le bien retiré par la plateforme : le motif de la liste, nul s'il n'y en a pas.
            'platform_hold' => $this->when(
                $isDetail && $appelantConnu,
                fn () => $this->whenHas('platform_hold_at', fn ($valeur): ?array => $valeur === null
                    ? null
                    : ['reason_code' => ModerationReasonCode::tryFrom((string) $this->platform_hold_reason)?->value]),
            ),
            // TCK-2672 — le code du motif, rendu à l'auteur avec le texte.
            'rejection_reason_code' => $this->when(
                $appelantConnu,
                fn () => $this->whenHas('rejection_reason_code'),
            ),
            'submitted_at' => $this->when(
                $appelantConnu,
                fn () => $this->whenHas('submitted_at', fn ($valeur) => $this->iso($valeur)),
            ),
            'approved_at' => $this->when(
                $appelantConnu,
                fn () => $this->whenHas('approved_at', fn ($valeur) => $this->iso($valeur)),
            ),
            'rejected_at' => $this->when(
                $appelantConnu,
                fn () => $this->whenHas('rejected_at', fn ($valeur) => $this->iso($valeur)),
            ),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * TCK-2637 — le bloc de `PropertyOccupancy`, ses dates calendaires en `Y-m-d` (ADR-0018).
     *
     * @param  array<string, mixed>  $block
     * @return array<string, mixed>
     */
    private function buildOccupancy(array $block): array
    {
        $block['vacant_since'] = $this->calendarDate($block['vacant_since']);
        if (is_array($block['next_lease'] ?? null)) {
            $block['next_lease']['start_date'] = $this->calendarDate($block['next_lease']['start_date']);
        }
        if (is_array($block['lease'] ?? null)) {
            $block['lease']['start_date'] = $this->calendarDate($block['lease']['start_date']);
            $block['lease']['end_date'] = $this->calendarDate($block['lease']['end_date']);
            $block['lease']['effective_end_date'] = $this->calendarDate($block['lease']['effective_end_date']);
        }
        if (is_array($block['current_month'] ?? null)) {
            $block['current_month']['due_date'] = $this->calendarDate($block['current_month']['due_date']);
        }
        // TCK-2915 — la date du prochain avis d'échéance (absente quand le bail n'est pas lisible).
        if (array_key_exists('next_due_notice_date', $block)) {
            $block['next_due_notice_date'] = $this->calendarDate($block['next_due_notice_date']);
        }

        return $block;
    }

    private function buildLocation(mixed $address, bool $avecLieuPublic = false): array
    {
        $quarter = $address?->neighborhood;
        $city = $address?->city;
        $region = $address?->region;
        $country = $address?->country;
        $parts = array_filter([$quarter, $city, $region, $country], fn ($v) => $v !== null && $v !== '');

        return [
            'full' => $parts === [] ? null : implode(', ', $parts),
            'quarter' => $quarter,
            'city' => $city,
            'region' => $region,
            'country' => $country,
            'latitude' => $address?->latitude !== null ? (float) $address->latitude : null,
            'longitude' => $address?->longitude !== null ? (float) $address->longitude : null,
            // TCK-633 (ADR-0062) — le rattachement au référentiel, relu par le formulaire.
            'geo_city_id' => $address?->geo_city_id,
            'geo_neighborhood_id' => $address?->geo_neighborhood_id,
            // TCK-3028 (suite) — la fiche publique seule : les slugs PUBLICS de la page de lieu du bien (`/places/{ville}
            // [/{quartier}]`), pour que le fil d'Ariane ne les devine plus de ses noms (ville homonyme, quartier libre).
            ...($avecLieuPublic ? ['place' => app(SlugPublicDeLieu::class)->deLAdresse($address)] : []),
        ];
    }

    private function computeAverageRating(): ?float
    {
        if ($this->resource->relationLoaded('reviews')) {
            $reviews = $this->resource->reviews;
            if ($reviews->isEmpty()) {
                return null;
            }

            return round((float) $reviews->avg('rating'), 2);
        }

        $avg = $this->resource->reviews()->where('is_approved', true)->avg('rating');

        return $avg !== null ? round((float) $avg, 2) : null;
    }

    private function computeReviewsCount(): int
    {
        if ($this->resource->relationLoaded('reviews')) {
            return $this->resource->reviews->count();
        }

        return (int) $this->resource->reviews()->where('is_approved', true)->count();
    }

    /**
     * TCK-142 — `is_agent` used to derive from a now-dropped column. "Agent"
     * here means the user holds a professional profile that can list
     * properties on behalf of the property's agency: an AgentProfile in that
     * agency. Un profil hors de toute agence ne suffit pas — c'est ce qui
     * présentait le courtier en agent sur n'importe quelle fiche (ADR-0030).
     *
     * TCK-502 — la méthode ne prend plus « le propriétaire » mais « un utilisateur » : le contact
     * principal peut être un collaborateur, et la question posée est la même pour lui.
     */
    private function actsAsAgent(User $user): bool
    {
        // TCK-595 (§4) — l'identifiant suffit : charger `agency` coûtait une requête par ligne.
        $agencyId = $this->resource->getAttribute('agency_id');
        if ($agencyId === null) {
            return false;
        }

        // TCK-603 (verif-603 m4) — sur la liste, l'amorce de la page a déjà jugé le couple.
        return MembershipCapabilityResolver::amorce('agent', (int) $user->id, (int) $agencyId)
            ?? $user->isAgentAt((int) $agencyId);
    }

    /** TCK-1000 — le personnel actif de l'agence du bien, ou le super-admin. */
    private function lePersonnelLit(User $user): bool
    {
        $agencyId = $this->resource->getAttribute('agency_id');

        return $user->agitEnConsole()
            || ($agencyId !== null && app(MembershipCapabilityResolver::class)->isStaffAt($user, (int) $agencyId));
    }

    /**
     * TCK-2638 (lot B2, vérification adverse d1) — la fin d'un boost se lit par le personnel de l'agence
     * du bien (ou le super-admin) et par son bailleur ({@see BailleurDuBien::est()}, qui ne coûte
     * aucune requête quand l'appelant n'est pas désigné par `user_id`). Sur la liste, l'amorce de
     * `PropertyController::index`, qui compte l'appelant parmi ses utilisateurs, juge le personnel en
     * mémoire.
     */
    private function leBoostSeLitPar(User $user): bool
    {
        return BailleurDuBien::est($user, $this->resource->getAttribute('user_id'), $this->resource->getAttribute('agency_id'), $this->resource)
            || $this->lePersonnelLit($user);
    }

    /** TCK-2639 — l'identifiant du profil de bailleur du titulaire, si l'appelant en ouvre la fiche. */
    private function profilDuBailleurLisible(User $user): ?int
    {
        $agencyId = $this->resource->getAttribute('agency_id');
        $ownerId = $this->resource->getAttribute('user_id');
        // TCK-3982 — un bien gardé par l'agence n'a pas de bailleur, donc pas de fiche à ouvrir.
        if ($agencyId === null || $ownerId === null || BailleurDuBien::gardeParLAgence($this->resource)) {
            return null;
        }
        $profil = OwnerProfile::query()->where('agency_id', $agencyId)->where('user_id', $ownerId)->first();

        return $profil !== null && OwnerProfilePolicy::isInActorAgency($user, $profil) && $user->can('viewDetail', $profil)
            ? (int) $profil->getKey()
            : null;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function buildOwner(): ?array
    {
        /** @var User|null $owner */
        $owner = $this->resource->owner;

        return $owner === null ? null : $this->buildUserLite($owner);
    }

    /**
     * TCK-502 — la personne que la carte de contact doit nommer, parce que c'est elle qui
     * recevra le message. Même forme que `owner`, pour que la carte n'ait qu'un repli à écrire.
     *
     * @return array<string, mixed>|null
     */
    /**
     * La règle du contact, jugée une fois par ressource : `primary_contact` et
     * `primary_contact_source` la lisent tous deux.
     *
     * @return array{contact: ?User, principal: mixed, source: ?string}
     */
    private function contactResolu(): array
    {
        return $this->contactResolu ??= PrimaryPropertyContact::resolve($this->resource);
    }

    private function buildPrimaryContact(): ?array
    {
        $contact = $this->contactResolu()['contact'];

        // TCK-590 — la fiche sait si le contact a un numéro, sans le révéler : sans numéro, ni
        // WhatsApp ni Appeler (qui menaient à une erreur). Le numéro lui-même ne sort qu'au geste
        // (`GET …/contact`, sous limiteur), jamais ici — contrainte 7.
        return $contact === null ? null : $this->buildUserLite($contact) + [
            // TCK-633 (lot C, tour 2) — « Appeler » seulement s'il existe un numéro SERVI : un
            // principal non vérifié ne l'est pas (`PropertyContactNumbers`, même règle que `…/contact`).
            'has_phone' => PropertyContactNumbers::hasPhone($this->resource, $contact),
            // TCK-633 (lot C) — le bouton WhatsApp de la fiche ne s'affiche que s'il existe un
            // numéro déclaré WhatsApp (`PropertyContactNumbers`, même règle que `…/contact`).
            'has_whatsapp' => PropertyContactNumbers::hasWhatsApp($this->resource, $contact),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function buildUserLite(User $user): array
    {
        return [
            'id' => $user->id,
            // P235.02 (TCK-2369) — nom, puis `username`, puis « — » : jamais `''` ni `null` pour un compte sans nom.
            'name' => $user->nameWithoutContact(),
            // TCK-177 — used to link the contact card to /agents/[slug]. TCK-2519 — le slug au nom
            // quand il est posé, le `username` sinon (la fiche redirige alors en 301).
            'slug' => $user->slugDeFiche(),
            'avatar_url' => $user->avatarUrl(),
            'is_agent' => $this->actsAsAgent($user),
            'member_since' => $this->iso($user->created_at),
            // TCK-598 (V8, contrainte 9) — un BOOLÉEN dérivé, jamais la date ni le numéro. Il ne
            // dépend pas de l'appelant (contrainte 2). Aucun « identité vérifiée » de personne :
            // le modèle n'en porte pas (le KYC est celui de l'agence, `agency.verified`).
            'phone_verified' => $user->phone_verified_at !== null,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function buildAgency(): ?array
    {
        /** @var Agency|null $agency */
        $agency = $this->resource->agency;
        if ($agency === null) {
            return null;
        }

        // TCK-603 (verif-603 m4) — la liste précharge la moyenne (`PropertyController::index`).
        $agencyRating = array_key_exists(self::AGENCY_RATING, $agency->getAttributes())
            ? $agency->getAttribute(self::AGENCY_RATING)
            : MemoDeLecture::retenir("note-de-l-agence:{$agency->id}", fn () => Review::query()
                ->where('reviewable_type', Agency::class)
                ->where('reviewable_id', $agency->id)
                ->where('is_approved', true)
                ->avg('rating'));

        return [
            'id' => $agency->id,
            'name' => $agency->name,
            'slug' => $agency->slug,
            'logo_url' => $agency->getFirstMediaUrl('logo') ?: null,
            'verified' => (bool) $agency->is_verified,
            'rating' => $agencyRating !== null ? round((float) $agencyRating, 2) : null,
            // TCK-633 (AC4) — un indépendant ne facture pas de frais d'agence : le formulaire masque le champ.
            'kind' => $agency->kind?->value,
            // TCK-2935 — le délai de réponse habituel de l'agence, la colonne même que sert sa fiche
            // publique (`PublicAgencyController`) : un seul écrivain (`RefreshDirectoryResponseTimes`),
            // donc une seule définition, `null` sous le seuil. Omis seulement quand la colonne n'est pas
            // chargée (sélection réduite d'une liste) — jamais un `null` inventé.
            ...(array_key_exists('median_response_minutes', $agency->getAttributes())
                ? ['median_response_minutes' => $agency->median_response_minutes]
                : []),
        ];
    }

    /**
     * TCK-539 — la conversion demandée si elle est produite, sinon la plus grande plus petite,
     * sinon `null` : `PublicPhotoUrl`. `preview` et `full` sont en file, et `getUrl()` rendait
     * une URL en 404 entre l'upload et le passage de `worker-media`.
     */
    private function urlFor(Media $media, string $conversion): ?string
    {
        if (request()->boolean('raw') && ! request()->routeIs('public.*') && Gate::allows('viewRaw', $media)) {
            return app(PrivateMediaAccess::class)->signedUrl($media);
        }

        return PublicPhotoUrl::upTo($media, $conversion, fn () => $this->watermarkRequired());
    }

    /**
     * TCK-106 — `original` exposes the unwatermarked source file.
     * Only return it when the caller is authorized to view raw media,
     * otherwise fall back to the largest watermarked conversion
     * so public consumers cannot bypass the watermark.
     *
     * TCK-356 — cette plus grande conversion est `full` (1600 px) ; TCK-539 — avec repli
     * sur `preview` puis `thumbnail` tant qu'elle n'est pas produite, jamais sur l'original.
     */
    private function originalUrlFor(Media $media): ?string
    {
        // TCK-598 (contrainte 2) — jamais sur une route `public.*` : le propriétaire y reçoit la
        // même conversion filigranée que n'importe qui, sinon la fiche dépend de l'appelant.
        if (! request()->routeIs('public.*') && Gate::allows('viewRaw', $media)) {
            // TCK-539 (D2) — l'original est sur le disque PRIVÉ : `getUrl()` n'y est servie par
            // personne. Il sort par l'URL d'API signée, émise ici après la décision `viewRaw`.
            return app(PrivateMediaAccess::class)->signedUrl($media);
        }

        return PublicPhotoUrl::upTo($media, 'full', fn () => $this->watermarkRequired());
    }

    /**
     * `Property::requiresWatermark()`, lu une fois par bien et non une fois par photo — et
     * seulement si une conversion produite n'est pas encore filigranée (`PublicPhotoUrl`).
     * Sans charger `agency` : dans une liste, le lot rattaché par `collection()` (une requête).
     */
    private function watermarkRequired(): bool
    {
        return $this->watermarkRequired ??= $this->resource->requiresWatermark();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function buildPriceHistory(): array
    {
        $history = $this->resource->relationLoaded('priceHistory')
            ? $this->resource->priceHistory
            : $this->resource->priceHistory()->get();

        return $history->map(fn (PropertyPriceHistory $entry) => [
            'id' => $entry->id,
            'old_price' => $entry->old_price !== null ? (float) $entry->old_price : null,
            'new_price' => $entry->new_price !== null ? (float) $entry->new_price : null,
            'currency' => $entry->currency?->value,
            'reason' => $entry->reason?->value,
            'changed_at' => $this->iso($entry->changed_at),
        ])->values()->all();
    }
}
