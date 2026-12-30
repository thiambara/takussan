<?php

namespace Tests\Support;

use App\Http\Resources\Accounting\MatchCandidateResource;
use App\Http\Resources\Api\Admin\AgencyProvisioningResource;
use App\Http\Resources\Api\Admin\ModerationItemResource;
use App\Http\Resources\Api\Admin\RadarAdvertiserRankingResource;
use App\Http\Resources\Api\Admin\RadarListingResource;
use App\Http\Resources\ConversationContextResource;
use App\Http\Resources\CustomerResource;
use App\Http\Resources\DocumentVersionResource;
use App\Http\Resources\LeasePaymentResource;
use App\Http\Resources\LeaseResource;
use App\Http\Resources\MaintenanceJournalEntryResource;
use App\Http\Resources\MediaResource;
use App\Http\Resources\OwnerProfileDetailResource;
use App\Http\Resources\PayoutClawbackResource;
use App\Http\Resources\PayoutMethodResource;
use App\Http\Resources\PayoutResource;
use App\Http\Resources\PropertyResource;
use App\Http\Resources\PropertyVisitResource;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Payout;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\RadarAdvertiser;
use App\Models\RadarListing;
use App\Models\RadarListingSnapshot;
use App\Models\User;
use App\Services\Accounting\MatchCandidate;
use App\Services\Lease\LeaseAttention;
use App\Services\Lease\LeaseDueSummary;
use App\Services\Maintenance\MaintenanceJournal;
use App\Services\Messaging\ConversationThreadContext;
use App\Services\Owners\OwnerDirectory;
use App\Services\Payout\ReprisesEnCours;
use App\Services\Property\PropertyOccupancy;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphOne;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Throwable;

/**
 * Fabrique le SUJET d'une ressource, hydraté avec des dates connues — TCK-327, AC2.
 *
 * L'énumération vit dans {@see ResourceInventory} ; ici on construit ce qu'elle a nommé. La
 * séparation n'est pas cosmétique : l'énumération doit rester lisible sans base de données (les
 * `#[DataProvider]` s'exécutent avant le conteneur), la fabrication exige la base.
 *
 * **Les dates ne sont pas devinées : elles sont lues dans le conteneur.** `getCasts()` donne le
 * type déclaré de chaque colonne, `getDates()` donne les horodatages implicites. On écrit
 * l'instant de référence sur tout ce qui est `datetime`, le jour de référence sur tout ce qui est
 * `date`, et l'on regarde ensuite ce que la ressource en fait. Aucune liste de champs n'est
 * recopiée : c'est très exactement la propriété qui manquait à AC2.
 *
 * ⚠ **Ce que la fabrication ne peut pas atteindre, et qu'il faut savoir en lisant un vert.**
 * 29 sites `whenLoaded()` dans 14 fichiers (mesuré le 2026-08-22 :
 * `grep -rn "whenLoaded(" app/Http/Resources | wc -l`) n'émettent leur clé que si la relation est
 * CHARGÉE. {@see self::chargerLesRelationsCitees()} en charge autant que le sujet le permet — les
 * noms sont extraits du source de la ressource, jamais listés à la main — mais une relation sans
 * ligne en base reste absente de la sortie, et ce qu'elle aurait émis n'est alors pas mesuré.
 */
final class ResourceSubjects
{
    /** L'instant de référence, et sa seule écriture licite sur le fil. */
    public const INSTANT = '2026-08-17 12:34:56';

    /** Le jour calendaire de référence, et sa seule écriture licite sur le fil. */
    public const JOUR = '2026-08-17';

    /**
     * Les ressources qui réservent des clés au TITULAIRE du sujet, et la colonne qui le désigne.
     * Fabriqué par sa seule factory, le sujet appartient à un autre utilisateur que l'appelant, et
     * ces branches ne s'exécuteraient jamais : chacune reçoit un second sujet, dont l'appelant est
     * le titulaire.
     *
     * @var array<class-string, string>
     */
    private const RESERVEES_AU_TITULAIRE = [
        // TCK-594 (ADR-0039 §6) — `account_identifier` et `account_holder_name` en clair.
        PayoutMethodResource::class => 'user_id',
        // TCK-808 (P23.02) — pièce, contact d'urgence, `notes` et `metadata` au lecteur de la fiche,
        // dont son auteur (fiche hors agence : `CustomerPolicy::view`).
        CustomerResource::class => 'added_by_id',
    ];

    /**
     * Les sujets d'une ressource, étiquetés pour que le message d'échec les nomme.
     *
     * @return array<string,mixed>
     */
    public static function pour(string $resource, ?User $appelant = null): array
    {
        if (array_key_exists($resource, ResourceInventory::SUJETS_SUR_MESURE)) {
            return self::surMesure($resource);
        }

        $sujets = [];

        foreach (ResourceInventory::modelesPour($resource) as $modele) {
            $sujets[class_basename($modele)] = self::modele($modele, $resource);

            if ($appelant !== null && array_key_exists($resource, self::RESERVEES_AU_TITULAIRE)) {
                $colonne = self::RESERVEES_AU_TITULAIRE[$resource];
                $attributs = $colonne === 'added_by_id'
                    ? ['added_by_id' => $appelant->id, 'agency_id' => null]
                    : [$colonne => $appelant->id];
                $sujets[class_basename($modele).' (titulaire)'] = self::modele($modele, $resource, $attributs);
            }
        }

        if ($resource === RadarListingResource::class) {
            foreach ($sujets as $sujet) {
                self::provenancesDatees($sujet);
            }
        }

        // TCK-2578 (ADR-0101 § 2) — `report` (qui porte `reported_at`) n'est servi qu'au personnel de
        // l'agence du BIEN ; le sujet de la factory est sur un bien sans agence. Un second sujet, sur
        // un bien d'agence, que {@see self::commeLeControleur()} fait lire comme l'index le pose pour
        // le personnel de cette agence.
        if ($resource === PropertyVisitResource::class) {
            $bien = Property::factory()->create(['agency_id' => Agency::factory()->create()->id]);
            $sujets['PropertyVisit (personnel)'] = self::modele(PropertyVisit::class, $resource, ['property_id' => $bien->id]);
        }

        // TCK-3186 — `payment_link_opened_at` n'est servi qu'au personnel de l'agence du bail ; le bail de la factory n'a
        // pas d'agence. Un second sujet, sur un bail d'agence, que {@see self::commeLeControleur()} fait lire à son agent.
        if ($resource === LeasePaymentResource::class) {
            $bail = Lease::factory()->create(['agency_id' => Agency::factory()->create()->id]);
            $sujets['LeasePayment (personnel)'] = self::modele(LeasePayment::class, $resource, ['lease_id' => $bail->id]);
        }

        // TCK-2637 — le bloc `occupancy` porte des dates (bail, échéance du mois, `vacant_since`) : un
        // bien loué avec son loyer du mois, et un bien vacant après un bail, que
        // {@see self::commeLeControleur()} fait lire comme `PropertyController` les pose.
        if ($resource === PropertyResource::class) {
            $agence = Agency::factory()->create();
            $loue = Property::factory()->create(['agency_id' => $agence->id]);
            $bail = Lease::factory()->create([
                'property_id' => $loue->id, 'agency_id' => $agence->id, 'status' => LeaseStatus::Active,
                'start_date' => now()->subMonth()->toDateString(), 'end_date' => now()->addYear()->toDateString(),
            ]);
            LeasePayment::factory()->create(['lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'due_date' => now()->startOfMonth()->toDateString()]);
            $sujets['Property (occupé, TCK-2637)'] = $loue->fresh();
            $vacant = Property::factory()->create(['agency_id' => $agence->id]);
            Lease::factory()->create([
                'property_id' => $vacant->id, 'agency_id' => $agence->id, 'status' => LeaseStatus::Expired,
                'start_date' => now()->subYears(2)->toDateString(), 'end_date' => now()->subMonths(2)->toDateString(),
            ]);
            $sujets['Property (vacant, TCK-2637)'] = $vacant->fresh();
        }

        // TCK-2642 — `attention[]` (`since`, `due_date`) et le résumé d'échéance (`next_due.due_date`) portent
        // des dates : un bail en retard de loyer avec une échéance à venir, et une fin proche, dont les blocs
        // sont posés par les services mêmes que `LeaseController` appelle (`include=attention,due_summary`).
        if ($resource === LeaseResource::class) {
            $bail = Lease::factory()->create([
                'status' => LeaseStatus::Active,
                'start_date' => now()->subMonths(3)->toDateString(), 'end_date' => now()->addMonths(2)->toDateString(),
            ]);
            foreach ([now()->subMonth(), now()->addMonth()] as $echeance) {
                LeasePayment::factory()->create([
                    'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Pending,
                    'paid_at' => null, 'due_date' => $echeance->toDateString(),
                ]);
            }
            $page = $bail->newCollection([$bail->fresh()]);
            LeaseAttention::for(null)->attach($page);
            LeaseDueSummary::attach($page);
            $sujets['Lease (file à traiter, TCK-2642)'] = $page->first();
        }

        return $sujets;
    }

    /**
     * Les branches qu'un contrôleur ouvre par un appel `with*()` APRÈS la construction de la ressource : sans lui, elles
     * restent filtrées dans toutes les résolutions, et le parcours ne saurait rien des dates qu'elles portent. Le parcours
     * les ouvre exactement comme la couche HTTP — mêmes appels, même ordre.
     */
    public static function commeLeControleur(JsonResource $instance): JsonResource
    {
        // TCK-2578 — `PropertyVisitController::index` pose les agences où le lecteur est personnel
        // (`visits.staff_agencies`) ; la ressource en décide du bloc `report` (l'agence du bien, elle,
        // est relue par `VisitReadContext` depuis TCK-2779). Posées pour le sujet sur un bien d'agence,
        // comme pour un lecteur du personnel de cette agence ; retirées sinon (la requête est partagée).
        if ($instance instanceof PropertyVisitResource) {
            $requete = request();
            $propertyId = (int) $instance->resource->property_id;
            $agencyId = Property::query()->whereKey($propertyId)->value('agency_id');
            if ($agencyId !== null) {
                $requete->attributes->set('visits.staff_agencies', [(int) $agencyId]);
            } else {
                $requete->attributes->remove('visits.staff_agencies');
            }

            return $instance;
        }

        // TCK-2637 — `PropertyController::index` / `show` posent, sur `include=online`, `is_online`
        // et, sur `include=occupancy`, le bloc d'occupation (lu ici par un super-admin, qui lit tout bail).
        if ($instance instanceof PropertyResource && $instance->resource instanceof Property && $instance->resource->exists) {
            $instance->resource->markOnline($instance->resource->isOnline());
            $lecteur = User::factory()->create();
            PlatformProfile::factory()->superAdmin()->create(['user_id' => $lecteur->id]);
            app(PropertyOccupancy::class)->attach(collect([$instance->resource]), $lecteur);

            return $instance;
        }

        // TCK-2392 — `RadarListingController::show` (et les deux autres contrôleurs de la fiche).
        if ($instance instanceof RadarListingResource) {
            return $instance->withNeighborhoodLink()->withProvenances();
        }

        // TCK-2803 — `LeaseController::index` / `show` posent, sur `include=tenant`, le bloc du locataire
        // (`avecLocataire`) : sans cet appel il n'est jamais rendu. Ouvert ici sans `fields[customers]`, le bloc entier.
        if ($instance instanceof LeaseResource) {
            return $instance->avecLocataire(true, null);
        }

        // TCK-3209 — `PayoutController::show` (et la réponse de chaque geste) pose le lecteur (`forViewer`), qui ouvre
        // `abilities` (des booléens) et `held_by_segregation` (`approve`, `pay` ou nul) : aucune date.
        if ($instance instanceof PayoutResource && $instance->resource instanceof Payout) {
            return $instance->forViewer(User::factory()->create());
        }

        // TCK-3186 — `LeasePaymentController::index` pose le lecteur (`avecGestes`), qui ouvre `abilities` et, pour qui
        // relance, `payment_link_opened_at` : une date. Lu ici par un agent de l'agence du bail (`remind`).
        if ($instance instanceof LeasePaymentResource && $instance->resource->lease?->agency_id !== null) {
            return $instance->avecGestes(AgentProfile::factory()->create(['agency_id' => $instance->resource->lease->agency_id])->user);
        }

        return $instance;
    }

    /**
     * TCK-2392 — `withProvenances()` lit la BASE, pas le sujet hydraté : la fusion (`merged_at`) et la présence relevée par
     * la collecte (un instantané) y sont posées à l'instant de référence, pour que ses trois dates sortent non nulles.
     */
    private static function provenancesDatees(Model $annonce): void
    {
        $instant = Carbon::parse(self::INSTANT, 'UTC');
        RadarListing::query()->whereKey($annonce->getKey())->toBase()->update(['merged_at' => $instant]);
        RadarListingSnapshot::query()->create([
            'radar_listing_id' => $annonce->getKey(), 'price' => 450000, 'first_seen_at' => $instant,
            'last_seen_at' => $instant, 'observations' => 1,
        ]);
    }

    /**
     * Un modèle hydraté : par sa factory quand elle existe, sinon par une instance NON PERSISTÉE
     * dont toutes les colonnes sont présentes.
     *
     * Le second cas n'est pas un pis-aller : cinq modèles du dépôt n'ont pas de factory
     * (`Announcement`, `AgencySubscription`, `Plan`, `DataExport`, `KycDossier`), et TCK-327 les
     * comptait comme non énumérables. Remplir toutes les colonnes à `null` rend `whenHas()`
     * satisfait — la clé est PRÉSENTE — sans inventer de valeur : c'est ce qui permet d'éprouver
     * la forme des dates qu'on y écrit ensuite.
     */
    /** @param  array<string,mixed>  $attributs */
    private static function modele(string $modele, string $resource, array $attributs = []): Model
    {
        /** @var Model $instance */
        if (self::aUneFactory($modele)) {
            $instance = $modele::factory()->create($attributs)->refresh();
        } else {
            $instance = new $modele;
            $colonnes = Schema::getColumnListing($instance->getTable());
            $instance->setRawAttributes(array_fill_keys($colonnes, null));
            $instance->setAttribute($instance->getKeyName(), 1);
        }

        self::hydraterLesDates($instance);
        self::chargerLesRelationsCitees($instance, $resource);

        return $instance;
    }

    private static function aUneFactory(string $modele): bool
    {
        return method_exists($modele, 'factory')
            && class_exists(Factory::resolveFactoryName($modele));
    }

    /**
     * Écrit l'instant/le jour de référence sur TOUTE colonne dont le conteneur dit qu'elle est
     * une date. Rien n'est deviné à partir du nom.
     */
    public static function hydraterLesDates(Model $modele): void
    {
        foreach ($modele->getCasts() as $attribut => $cast) {
            $type = strtolower((string) strtok((string) $cast, ':'));

            if (in_array($type, ['date', 'immutable_date'], true)) {
                $modele->setAttribute($attribut, Carbon::parse(self::JOUR, 'UTC'));
            } elseif (in_array($type, ['datetime', 'immutable_datetime', 'timestamp', 'custom_datetime'], true)) {
                $modele->setAttribute($attribut, Carbon::parse(self::INSTANT, 'UTC'));
            }
        }

        foreach ($modele->getDates() as $attribut) {
            $modele->setAttribute($attribut, Carbon::parse(self::INSTANT, 'UTC'));
        }
    }

    /**
     * Charge les relations que le SOURCE de la ressource cite, et hydrate leurs dates.
     *
     * Les noms sont extraits du fichier — `whenLoaded('x')`, `relationLoaded('x')`, `load('x')` —
     * et non listés ici : une liste écrite à la main divergerait au premier `whenLoaded` ajouté,
     * et le dispositif perdrait de la portée sans rien faire rougir.
     *
     * Une relation singulière qui se charge à `null` est LAISSÉE CHARGÉE, et c'est le choix sûr :
     * `whenLoaded()` rend alors `null` — jamais un `MissingValue` — donc la ressource émet la clé
     * à `null` au lieu de déréférencer un objet fantôme. La décharger reproduirait au contraire le
     * cas « relation absente », que 29 sites `whenLoaded` traitent déjà et que ce parcours
     * n'atteint de toute façon pas.
     */
    private static function chargerLesRelationsCitees(Model $modele, string $resource): void
    {
        if (! $modele->exists) {
            self::greffherLesRelationsCitees($modele, $resource);

            return;
        }

        foreach (self::relationsCitees($resource) as $relation) {
            if (! method_exists($modele, $relation)) {
                continue;
            }

            try {
                $modele->loadMissing($relation);
            } catch (Throwable) {
                $modele->unsetRelation($relation);

                continue;
            }

            if (! $modele->relationLoaded($relation)) {
                // Une clé étrangère nulle laisse `loadMissing()` sans rien poser : on greffe.
                self::greffer($modele, $relation);

                continue;
            }

            $valeur = $modele->getRelation($relation);

            if ($valeur === null || ($valeur instanceof EloquentCollection && $valeur->isEmpty())) {
                self::greffer($modele, $relation);
                $valeur = $modele->getRelation($relation);
            }

            if ($valeur instanceof Model) {
                self::hydraterLesDates($valeur);
            } elseif ($valeur instanceof EloquentCollection) {
                $valeur->each(fn ($lie) => $lie instanceof Model ? self::hydraterLesDates($lie) : null);
            }
        }
    }

    /**
     * Sur un sujet NON PERSISTÉ, aucune relation ne peut se charger depuis la base : on GREFFE une
     * instance vide du modèle lié, dates hydratées.
     *
     * Sans cela, les cinq modèles sans factory n'atteindraient aucune de leurs branches
     * `whenLoaded` — et c'est justement là que vivent les dates imbriquées, celles que
     * `resolve()` ne filtre pas et qu'un parcours non récursif rate.
     */
    private static function greffherLesRelationsCitees(Model $modele, string $resource): void
    {
        foreach (self::relationsCitees($resource) as $nom) {
            if (! method_exists($modele, $nom)) {
                continue;
            }

            try {
                $relation = $modele->{$nom}();
            } catch (Throwable) {
                continue;
            }

            if (! $relation instanceof Relation) {
                continue;
            }

            self::greffer($modele, $nom);
        }
    }

    private static function greffer(Model $modele, string $nom): void
    {
        try {
            $relation = $modele->{$nom}();
        } catch (Throwable) {
            return;
        }

        if (! $relation instanceof Relation) {
            return;
        }

        $lie = $relation->getRelated()->newInstance();
        $lie->setRawAttributes(array_fill_keys(Schema::getColumnListing($lie->getTable()), null));
        $lie->setAttribute($lie->getKeyName(), 1);
        self::hydraterLesDates($lie);

        $modele->setRelation(
            $nom,
            $relation instanceof BelongsTo || $relation instanceof HasOne || $relation instanceof MorphOne || $relation instanceof MorphTo
                ? $lie
                : new EloquentCollection([$lie]),
        );
    }

    /** @return array<int,string> */
    private static function relationsCitees(string $resource): array
    {
        $chemin = __DIR__.'/../../app/Http/Resources/'
            .str_replace('\\', '/', substr($resource, strlen('App\\Http\\Resources\\'))).'.php';

        if (! is_file($chemin)) {
            return [];
        }

        preg_match_all(
            "/(?:whenLoaded|relationLoaded|loadMissing|->load)\(\s*'([A-Za-z0-9_.]+)'/",
            (string) file_get_contents($chemin),
            $trouves,
        );

        return array_values(array_unique($trouves[1] ?? []));
    }

    /**
     * Une ligne de `UnifiedModerationService::hydrateItems()`, clé pour clé. Les dates du `selectRaw`
     * unifié sont exactement ce que rend le pilote PDO sur une colonne `timestamp` : des CHAÎNES,
     * jamais passées par un cast Eloquent.
     *
     * @param  array<string,mixed>|null  $claim
     * @return array<string,mixed>
     */
    private static function ligneDeModeration(?array $claim): array
    {
        return [
            'id' => 'property:1',
            'source_type' => 'property',
            'source_id' => 1,
            'type' => 'property',
            'status' => 'pending',
            'subject_type' => 'property',
            'subject_id' => 1,
            'subject' => null,
            'reporter' => null,
            'agency' => null,
            'reason' => 'Bien en attente de validation',
            'reported_count' => 0,
            'suspicious' => false,
            'duplicate' => null,
            'claim' => $claim,
            'reported_at' => self::INSTANT,
            'created_at' => self::INSTANT,
        ];
    }

    /**
     * Les cinq ressources qu'aucun modèle n'adosse. Chaque recette reproduit ce que la couche
     * appelante passe RÉELLEMENT — c'est le seul point où la fabrication a le droit d'écrire des
     * valeurs, et écrire autre chose que la réalité ferait mesurer un contrat imaginaire.
     *
     * @return array<string,mixed>
     */
    private static function surMesure(string $resource): array
    {
        return match ($resource) {
            MatchCandidateResource::class => [
                // `PaymentSearchService` passe `$p->paid_at?->toDateString()` : le DTO reçoit DÉJÀ
                // une date tronquée. On lui donne donc exactement cela, et non un instant — sans
                // quoi ce test mesurerait une ressource que le dépôt n'exécute pas.
                'DTO' => new MatchCandidate(
                    id: 1,
                    type: 'booking_payment',
                    label: 'Paiement de réservation',
                    amount: '150000.00',
                    currency: 'XOF',
                    reference: 'REF-2026-08',
                    paidAt: self::JOUR,
                    payerName: 'Awa Ndiaye',
                ),
            ],
            ModerationItemResource::class => [
                'selectRaw' => self::ligneDeModeration(claim: null),
                // TCK-597 (ADR-0043 §7) — un élément pris en charge porte deux dates de PLUS, et
                // celles-là viennent du cast `datetime` de `ModerationClaim` : des Carbon.
                'selectRaw, pris en charge' => self::ligneDeModeration(claim: [
                    'by' => ['id' => 1, 'name' => 'Awa Ndiaye'],
                    'claimed_at' => Carbon::parse(self::INSTANT, 'UTC'),
                    'expires_at' => Carbon::parse(self::INSTANT, 'UTC')->addMinutes(15),
                ]),
            ],
            AgencyProvisioningResource::class => [
                'tableau' => [
                    'agency' => tap(Agency::factory()->create(), self::hydraterLesDates(...)),
                    'admin' => tap(User::factory()->create(), self::hydraterLesDates(...)),
                ],
            ],
            MediaResource::class,
            DocumentVersionResource::class => [
                'Media' => self::media(),
            ],
            // TCK-2393 — une ligne du classement : l'annonceur, plus les trois `withCount` que pose le contrôleur. Le
            // détail (`withDetails()`) n'est fait que de comptes, de noms et de montants : aucune date.
            RadarAdvertiserRankingResource::class => [
                'RadarAdvertiser + withCount' => tap(
                    RadarAdvertiser::factory()->create(['do_not_contact_at' => Carbon::parse(self::INSTANT, 'UTC')])->refresh(),
                    self::hydraterLesDates(...),
                )->setAttribute('listings_count', 3)->setAttribute('published_count', 1)->setAttribute('outreaches_count', 2),
            ],
            // TCK-2630 — la colonne de contexte d'un fil : la seule date est `maintenance.scheduled_at`
            // (cast `datetime`) ; la fiche est rendue pour que le parcours atteigne `customer`.
            ConversationContextResource::class => [
                'DTO' => new ConversationThreadContext(
                    property: null,
                    lease: null,
                    maintenance: tap(
                        MaintenanceRequest::factory()->create(['scheduled_at' => Carbon::parse(self::INSTANT, 'UTC')])->refresh(),
                        self::hydraterLesDates(...),
                    ),
                    customerShown: true,
                    customer: Customer::factory()->create(),
                    customerReadable: true,
                    referent: User::factory()->create(),
                    // TCK-2858 — trois instants de plus : la dernière visite, la demande liée, le premier contact.
                    lastVisit: tap(PropertyVisit::factory()->create()->refresh(), self::hydraterLesDates(...)),
                    contactLead: tap(PropertyContactLead::factory()->create()->refresh(), self::hydraterLesDates(...)),
                    firstContactAt: Carbon::parse(self::INSTANT, 'UTC'),
                    origin: 'form',
                ),
            ],
            // TCK-2640 — la fiche d'un bailleur, telle que la compose le contrôleur : deux instants
            // (`joined_at`, `last_payout.processed_at`, casts `datetime`) ; `next_payout` arrive déjà
            // sérialisé par le relevé.
            OwnerProfileDetailResource::class => [
                'tableau' => (function (): array {
                    $profile = OwnerProfile::factory()->create();
                    Payout::factory()->create([
                        'agency_id' => $profile->agency_id, 'landlord_id' => $profile->user_id,
                        'payee_role' => PayeeRole::Landlord, 'status' => PayoutStatus::Completed,
                        'processed_at' => Carbon::parse(self::INSTANT, 'UTC'),
                    ]);

                    return app(OwnerDirectory::class)->detail($profile->refresh(), '2026-08', true);
                })(),
            ],
            // TCK-2786 — deux entrées du journal, lues comme le contrôleur les lit : une transition
            // avec son auteur, et un geste du système (`actor` nul). La seule date est `at`
            // (`created_at`, cast `datetime`).
            MaintenanceJournalEntryResource::class => (function (): array {
                $journal = app(MaintenanceJournal::class);
                $demande = MaintenanceRequest::factory()->create();
                $journal->record($demande, MaintenanceJournal::STATUS_PREFIX.'assigned', User::factory()->create(), ['from' => 'open', 'to' => 'open']);
                $journal->record($demande, MaintenanceJournal::STATUS_PREFIX.'auto_closed', null, ['from' => 'completed', 'to' => 'closed']);
                [$transition, $systeme] = $journal->entriesOf($demande)->get()->all();

                return [
                    'Activity, transition' => tap($transition, self::hydraterLesDates(...)),
                    'Activity, système' => tap($systeme, self::hydraterLesDates(...)),
                ];
            })(),
            // TCK-4012 — une reprise lue par la liste même du contrôleur : `refunded_at` sort de la base en chaîne SQL brute.
            PayoutClawbackResource::class => [
                'DB::table, par la liste' => (function (): object {
                    $agent = AgentProfile::factory()->create();
                    $payout = Payout::factory()->create(['agency_id' => $agent->agency_id, 'payee_role' => PayeeRole::Landlord, 'status' => PayoutStatus::Completed]);
                    DB::table('payout_clawbacks')->insert([
                        'agency_id' => $agent->agency_id, 'landlord_id' => $payout->landlord_id, 'part' => 'payment', 'source_payout_id' => $payout->id,
                        'refund_amount' => 30000, 'commission_rate' => 8, 'commission_amount' => 2400, 'amount' => 27600, 'currency' => 'XOF',
                        'refunded_at' => Carbon::parse(self::INSTANT, 'UTC')->toDateTimeString(),
                    ]);

                    return app(ReprisesEnCours::class)->liste($agent->user, 1)->items()[0];
                })(),
            ],
            default => [],
        };
    }

    /**
     * Un `Spatie\…\Media` non persisté : le paquet n'offre pas de factory, et le persister
     * exigerait un fichier sur disque que la forme des dates ne demande pas.
     */
    private static function media(): Media
    {
        $media = new Media;
        $media->setRawAttributes([
            'id' => 1,
            'model_type' => Document::class,
            'model_id' => 1,
            'uuid' => '00000000-0000-4000-8000-000000000001',
            'collection_name' => 'versions',
            'name' => 'contrat',
            'file_name' => 'contrat.pdf',
            'mime_type' => 'application/pdf',
            // `versions` est privée (TCK-538, ADR-0029 §3) : le disque privé, pas `public`.
            'disk' => config('media-library.disk_name'),
            'conversions_disk' => config('media-library.disk_name'),
            'size' => 1024,
            'manipulations' => '[]',
            'custom_properties' => json_encode([
                'is_active' => true,
                'version_number' => 3,
                'comment' => 'Version signée',
                'uploaded_by_id' => 1,
            ]),
            'generated_conversions' => '[]',
            'responsive_images' => '[]',
            'order_column' => 1,
        ]);

        self::hydraterLesDates($media);

        return $media;
    }
}
