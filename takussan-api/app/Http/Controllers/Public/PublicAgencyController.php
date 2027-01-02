<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Public\IndexPublicProfilesRequest;
use App\Http\Requests\Public\PublicPortfolioRequest;
use App\Http\Resources\PropertyResource;
use App\Http\Resources\ReviewResource;
use App\Models\Agency;
use App\Models\AgencySpotlight;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use App\Rules\ProfilGoogleBusiness;
use App\Services\Geo\GeoAddressCanonicalizer;
use App\Services\Public\AgencyShowcase;
use App\Services\Public\PublicProfileFacts;
use App\Services\Seo\DatesDeProfil;
use App\Support\CaseInsensitive;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

/**
 * TCK-177 + TCK-276 — public agency profile.
 *
 * `GET /api/public/agencies/{slug}` returns the agency contact card,
 * its agents (enriched with specialty + portfolio_count), the public
 * portfolio, derived stats, and approved reviews.
 */
class PublicAgencyController extends Controller
{
    /**
     * L'INDEX PUBLIC DES AGENCES — TCK-436.
     *
     * `GET /api/public/agencies?filter[search]=…&filter[city]=…&sort=…&page=…&per_page=…`
     *
     * ────────────────────────────────────────────────────────────────────────────────────────────
     * 1. CE QUE « PRÉSENCE PUBLIQUE » VEUT DIRE, ET POURQUOI C'EST ÉCRIT ICI
     * ────────────────────────────────────────────────────────────────────────────────────────────
     *
     * Une agence entre dans l'index si **elle est active** et si **elle publie au moins un bien
     * visible publiquement** — {@see Property::scopePublicPortfolio()}, qui est l'INTERSECTION du
     * prédicat du sitemap et de celui que sa propre fiche affiche.
     *
     * Les deux conditions se justifient par ce qu'elles empêchent, pas par ce qu'elles décrivent :
     *
     * · **le statut** — l'index est un annuaire indexable ; y annoncer une agence suspendue, c'est
     *   la recommander. C'est le pendant strict du `status=active` que
     *   {@see PublicAgentController::show()} applique déjà aux personnes.
     * · **le portefeuille** — une agence sans aucune annonce mène à une fiche vide. *Un index qui
     *   promet un portefeuille et livre un écran vide est pire qu'une agence absente de l'index :
     *   le visiteur a cliqué.*
     *
     * ⚠ La condition de statut est **plus stricte que celle de `show()`**, qui sert n'importe
     * quelle agence par son slug quel que soit son statut. L'écart est délibéré et va dans le seul
     * sens sûr : une agence peut être joignable par un lien qu'on lui a donné sans être
     * *recommandée* par un annuaire. L'inverse — lister ce que la fiche refuserait — serait le
     * défaut.
     *
     * ────────────────────────────────────────────────────────────────────────────────────────────
     * 2. AUCUN CHAMP DE CONTACT, ET C'EST LE CŒUR DE LA FORME DE SORTIE
     * ────────────────────────────────────────────────────────────────────────────────────────────
     *
     * `show()` publie `email` et `phone` de l'agence, une fiche à la fois. L'index n'en publie
     * **aucun**, et pas davantage la moindre coordonnée d'un membre d'équipe.
     *
     * La raison n'est pas que l'adresse d'une agence serait secrète — c'est qu'un index PAGINÉ,
     * ANONYME et FILTRABLE transforme une donnée consultable en donnée MOISSONNABLE : c'est
     * exactement ce que le retrait de l'e-mail personnel dans `show()` ci-dessous appelle un
     * *« turnkey harvesting vector »*, et ce que TCK-441 vient de retirer de la fiche d'agent. Le
     * ticket l'exige en toutes lettres ; un test le vérifie sur la charge sérialisée ENTIÈRE et
     * non champ par champ — `tests/Feature/Public/PublicProfileIndexTest.php`.
     *
     * ⚠ Il est écrit comme un CHEMIN DE FICHIER, jamais comme un nom de classe qualifié. Le fixer
     * `fully_qualified_strict_types` de Pint promeut un tel nom, même dans un docblock, en import
     * réel — mesuré deux fois sur ce fichier le 2026-08-28. Un import de l'espace de noms des
     * tests depuis `app/` désigne une classe d'`autoload-dev`, absente sous
     * `composer install --no-dev` ; `scripts/check-deps-dev-atteignables.mjs` l'a attrapé les deux
     * fois. *Un renvoi de commentaire promu en import est une 500 en production, écrite par un
     * formateur de code.*
     *
     * Le second demi-verrou est le plafond de `per_page`
     * ({@see IndexPublicProfilesRequest::PER_PAGE_MAX}) : `PublicPropertyController::index()` n'en
     * a aucun, et une route qui énumère des personnes ne peut pas se le permettre.
     *
     * ────────────────────────────────────────────────────────────────────────────────────────────
     * 3. `QueryBuilder::for()` DIRECTEMENT, ET NON `Agency::buildQuery()`
     * ────────────────────────────────────────────────────────────────────────────────────────────
     *
     * `buildQuery()` monte la configuration DÉCLARÉE SUR LE MODÈLE, taillée pour la console :
     * `$requestFilterable` y ouvre `filter[status]`, `$queryFields` expose `commission_rate` et
     * `settings`, `$requestSearchFields` route `filter[search]` vers Meilisearch — donc vers
     * `email` et `license_number` indexés. Sur une route anonyme, hériter d'une liste blanche
     * écrite pour un autre public est la manière la plus ordinaire de fuiter : *une liste blanche
     * n'est blanche que relativement à l'appelant pour lequel on l'a écrite.*
     *
     * L'allowlist ci-dessous est donc écrite pour CE public, et le précédent existe déjà dans le
     * dépôt (`AuditLogController`, `CrossTenantAuditController`).
     *
     * ⚠ La recherche est en SQL et non via Scout, délibérément : TCK-436 range Meilisearch en hors
     * périmètre, et un index qui dépend de la fraîcheur d'un index externe rendrait des résultats
     * différents de ceux que la base contient.
     *
     * ────────────────────────────────────────────────────────────────────────────────────────────
     * 4. L'ORDRE EST TOTAL — la leçon de pagination de TCK-431
     * ────────────────────────────────────────────────────────────────────────────────────────────
     *
     * `portfolio_count` et `name` ne départagent pas toutes les lignes. Sous PostgreSQL, deux
     * pages successives d'un tri non total peuvent rendre deux fois la même ligne et jamais une
     * autre, **sans que rien ne rougisse**. `->orderBy('agencies.id')` est appliqué APRÈS
     * `allowedSorts()`/`defaultSort()` — spatie applique les tris immédiatement (mesuré :
     * `SortsQuery::allowedSorts()` appelle `addRequestedSortsToQuery()` avant de rendre) — donc il
     * arrive en dernière position du `ORDER BY` et ne change jamais le tri demandé.
     */
    public function index(IndexPublicProfilesRequest $request): JsonResponse
    {
        $base = self::agencesDeLAnnuaire()
            // `withCount` produit une sous-requête corrélée nommée : c'est ce qui rend
            // `sort=-portfolio_count` possible sans jointure ni `GROUP BY` sur la page.
            ->withCount(['properties as portfolio_count' => fn (Builder $q) => $q->publicPortfolio()]);

        self::filtrerParVille($base, $request->ville());

        $agences = QueryBuilder::for($base, $request)
            ->allowedFilters(
                AllowedFilter::callback('search', function (Builder $q, mixed $valeur) {
                    if (! is_string($valeur) || trim($valeur) === '') {
                        return;
                    }
                    // ⚠ `CaseInsensitive::sql()` et `::fold()` VONT PAR PAIRE : `lower()` nu
                    // sous `--locale=C` ne replie que l'ASCII, et `strtolower()` de PHP non
                    // plus (ADR-0025). Replier d'un seul côté déplacerait le défaut.
                    $q->whereRaw(
                        CaseInsensitive::sql('agencies.name').' LIKE ?',
                        ['%'.CaseInsensitive::fold(trim($valeur)).'%'],
                    );
                    // `delimiter('')` : spatie découperait sinon la saisie à la virgule, et le
                    // tableau qui en sort faisait ignorer la recherche (P187.01, TCK-1843).
                })->delimiter(''),
                // `filter[city]` est appliqué sur `$base` ci-dessus et non ici : il porte sur une
                // relation MORPHE de la relation `properties`, que `AllowedFilter` ne sait pas
                // exprimer. Il est déclaré quand même — sans quoi spatie lève
                // `InvalidFilterQuery` sur un paramètre que l'endpoint honore pourtant.
                AllowedFilter::callback('city', fn () => null),
            )
            ->allowedSorts('portfolio_count', 'name')
            ->defaultSort('-portfolio_count')
            ->orderBy('agencies.id')
            ->with(['addresses', 'media'])
            ->paginate($request->tailleDePage())
            ->withQueryString();

        $ids = $agences->getCollection()->map(fn (Agency $a) => (int) $a->id)->all();
        $portefeuilles = PublicProfileFacts::portefeuilles('agency_id', $ids);
        $avis = PublicProfileFacts::avis(Agency::class, $ids);
        // TCK-2518 — la vitrine : trois photos de biens publics et les baux signés du mois, par lot.
        $vitrine = app(AgencyShowcase::class);
        $couvertures = $vitrine->covers($agences->getCollection());
        $bauxDuMois = $vitrine->leasesSignedThisMonth($ids);
        // TCK-3021 — le `<lastmod>` du sitemap : cf. `DatesDeProfil`.
        $datesDuPortefeuille = DatesDeProfil::duPortefeuille('agency_id', $ids);

        // TCK-2520 — une ligne de l'annuaire, réutilisée pour la place « Mise en avant » ci-dessous.
        $enLigne = function (Agency $agence, array $portefeuilles, array $avis, array $couvertures, array $bauxDuMois) use ($datesDuPortefeuille): array {
            $portefeuille = $portefeuilles[(int) $agence->id];

            return [
                'id' => $agence->id,
                'slug' => $agence->slug,
                'name' => $agence->name,
                // ⚠ **`description` n'est PAS servi ici, et c'est le test d'AC3 qui l'a tranché.**
                // C'est du texte libre saisi par l'agence, et la garde de PII l'a attrapé sur une
                // description qui portait « Nous écrire : contact@… » — parfaitement licite sur une
                // fiche, mais servi par paquets de 48 et filtrable, c'est le même vecteur de
                // moisson que les champs de contact qu'on retire juste au-dessus. *Un champ de
                // texte libre est un champ de contact que personne n'a déclaré.* Le § Direction UX
                // du ticket ne le demande pas non plus : ville, volume, note, enseigne.
                'is_verified' => (bool) $agence->is_verified,
                // `getFirstMediaUrl()` et NON `$agence->logo_url` : cet attribut n'existe pas
                // (ni colonne, ni accesseur — mesuré le 2026-08-28), il rend donc toujours null.
                // La collection `logo` est déclarée par `Agency::registerMediaCollections()`.
                'logo_url' => $agence->getFirstMediaUrl('logo') ?: null,
                // La ville PRINCIPALE est celle du portefeuille, pas l'adresse de l'établissement :
                // le visiteur cherche où l'agence OPÈRE. Cf. `PublicProfileFacts::portefeuilles()`.
                'city' => $portefeuille['cities'][0] ?? null,
                'cities' => $portefeuille['cities'],
                'portfolio_count' => $portefeuille['portfolio_count'],
                'rent_count' => $portefeuille['rent_count'],
                'sale_count' => $portefeuille['sale_count'],
                'reviews' => $avis[(int) $agence->id],
                // TCK-2518 — ni `tagline` ni `highlights` ici : du texte libre, servi par paquets de 48
                // et filtrable, est le vecteur de moisson que `description` est déjà (cf. ci-dessus).
                // La fiche les sert, une à la fois.
                'cover' => $couvertures[(int) $agence->id] ?? [],
                'leases_signed_this_month' => $bauxDuMois[(int) $agence->id] ?? 0,
                'median_response_minutes' => $agence->median_response_minutes,
                'updated_at' => DatesDeProfil::iso($agence->updated_at, $datesDuPortefeuille[(int) $agence->id] ?? null),
            ];
        };
        $data = $agences->getCollection()
            ->map(fn (Agency $agence) => $enLigne($agence, $portefeuilles, $avis, $couvertures, $bauxDuMois))
            ->values()->all();

        // TCK-2520 (ADR-0092) — la place « Mise en avant » de la ville demandée (sans ville : celle de
        // l'annuaire entier), À CÔTÉ de la liste : l'agence y garde son rang (décision 1a). Elle n'est
        // émise que si l'agence passe le filtre de `data` pour cette ville, ville comprise :
        // suspendue, `individual`, sans bien public, ou sans bien public DANS cette ville, jamais.
        $miseEnAvant = $this->miseEnAvant($request->ville());
        $spotlight = $miseEnAvant === null ? null : $enLigne(
            $miseEnAvant,
            PublicProfileFacts::portefeuilles('agency_id', [(int) $miseEnAvant->id]),
            PublicProfileFacts::avis(Agency::class, [(int) $miseEnAvant->id]),
            $vitrine->covers([$miseEnAvant]),
            $vitrine->leasesSignedThisMonth([(int) $miseEnAvant->id]),
        );

        return $this->json([
            'data' => $data,
            'meta' => $this->paginationMeta($agences, [
                // La FACETTE de ville, dérivée du catalogue éligible : le front ne compose aucune
                // liste de villes, il rend celle-ci. Une liste écrite côté front serait juste le jour
                // où on l'écrit — et le catalogue bouge sans que le dépôt change.
                'cities' => PublicProfileFacts::villesDuCatalogue('agency_id')->all(),
            ]),
            'spotlight' => $spotlight,
        ]);
    }

    /**
     * Les agences que l'annuaire peut lister : actives, `standard`, avec au moins un bien public.
     *
     * TCK-1313 (P85.04) — un espace `individual` n'est pas une agence de l'annuaire : la personne y
     * a déjà sa fiche sous `/agents/{slug}`. Même filtre dans `show()` et `properties()`, sans quoi
     * l'annuaire et la fiche se contrediraient. TCK-2520 — la place « Mise en avant » passe par le
     * même filtre : une place ne ramène jamais une agence que l'annuaire refuse (ADR-0092 § 4).
     * TCK-2525 — et l'achat de la place le compose (`SpotlightPurchaseService`) : on ne vend pas une
     * place qui ne s'afficherait pas.
     *
     * @return Builder<Agency>
     */
    public static function agencesDeLAnnuaire(): Builder
    {
        return Agency::query()
            ->where('agencies.status', AgencyStatus::Active)
            ->where('agencies.kind', AgencyKind::Standard)
            // TCK-2937 (ADR-0125 § 5) — une agence ouverte en libre-service et pas encore vérifiée.
            ->visibleInPublicDirectory()
            ->whereHas('properties', fn (Builder $q) => $q->publicPortfolio());
    }

    /**
     * `filter[city]` : au moins un bien public dont l'adresse porte ce nom de ville. Une seule
     * écriture, pour la liste et pour la place « Mise en avant » (TCK-2520, ADR-0092 § 4) : une
     * vitrine qui jugerait la ville autrement que `data` montrerait à Dakar une agence que la liste de
     * Dakar refuse.
     *
     * @param  Builder<Agency>  $agences
     */
    public static function filtrerParVille(Builder $agences, ?string $ville): void
    {
        if ($ville === null) {
            return;
        }

        $agences->whereHas('properties', fn (Builder $q) => $q->publicPortfolio()
            ->whereHas('address', fn ($a) => $a->whereRaw(
                CaseInsensitive::sql('city').' = ?',
                [CaseInsensitive::fold($ville)],
            )));
    }

    /**
     * TCK-2520 (ADR-0092 § 5) — l'agence de la place active pour cette ville, si elle est éligible.
     * La ville du filtre est un NOM : celle du référentiel qui le porte, unique dans le pays ; un nom
     * ambigu ou inconnu n'a pas de vitrine. Sans filtre, la place de l'annuaire entier.
     */
    private function miseEnAvant(?string $ville): ?Agency
    {
        $villeId = null;
        if ($ville !== null) {
            $villeId = app(GeoAddressCanonicalizer::class)->villeParNom($ville, null)?->id;
            if ($villeId === null) {
                return null;
            }
        }

        $place = AgencySpotlight::query()->activeAt($villeId, now())->first();

        if ($place === null) {
            return null;
        }

        // La requête de `data`, filtre de ville compris : la place n'ajoute aucune agence à la liste.
        $eligible = self::agencesDeLAnnuaire()->whereKey($place->agency_id);
        self::filtrerParVille($eligible, $ville);

        return $eligible->with(['addresses', 'media'])->first();
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        // TCK-600 (ADR-0048) — une agence suspendue ou désactivée quitte le site : la fiche suit
        // l'annuaire (`index`), qui ne liste que les agences `active`.
        $publique = fn () => Agency::query()
            ->where('status', AgencyStatus::Active)
            ->where('kind', AgencyKind::Standard)
            // TCK-2937 (ADR-0125 § 5) — pas de fiche publique avant la première vérification.
            ->visibleInPublicDirectory()
            ->with('addresses');

        // TCK-3022 (ADR-0141 § 4) — le slug courant d'abord ; sinon un slug QUITTÉ (`former_slugs`),
        // sous les mêmes filtres : la réponse porte alors `canonical_slug`, que le front redirige.
        $agency = $publique()->where('slug', $slug)->first()
            ?? $publique()->whereJsonContains('former_slugs', $slug)->orderBy('id')->first();

        abort_if($agency === null, 404);

        // Base query (non limitée) — sert aux stats globales.
        // TCK-598 (V15) — `publicPortfolio()`, le prédicat de l'index des profils (même motif que
        // `PublicAgentController::show()`), ici et aux trois requêtes suivantes.
        $portfolioBase = fn () => Property::query()
            ->where('agency_id', $agency->id)
            ->publicPortfolio();

        $portfolio = $portfolioBase()
            ->with(['address', 'media'])
            ->orderByDesc('published_at')
            ->orderByDesc('created_at')
            ->limit(48)
            ->get();

        $rentCount = $portfolioBase()->where('contract_type', ContractType::Rent)->count();
        $saleCount = $portfolioBase()->where('contract_type', ContractType::Sale)->count();
        $portfolioTotal = $portfolioBase()->count();
        // Jointure : le portefeuille entre par sa sous-requête d'identifiants, sans quoi les
        // colonnes nues du scope (`status`, `visibility`) deviendraient ambiguës (piège n°7).
        $citiesCount = Property::query()
            ->whereIn('properties.id', $portfolioBase()->select('properties.id'))
            ->join('addresses', function ($join) {
                $join->on('addresses.addressable_id', '=', 'properties.id')
                    ->where('addresses.addressable_type', '=', Property::class);
            })
            ->distinct()
            ->count('addresses.city');

        // TCK-276 — l'équipe publique combine 3 sources dédupliquées :
        //   1. AgentProfile (staff agent officiel)
        //   2. AgencyAdminProfile (admin agence — publie aussi)
        //   3. Publishers de biens publics (Property.user_id) — typiquement
        //      des OwnerProfile (TCK-142 — Property.user_id = bailleur), mais
        //      affichés comme contact côté fiche bien donc attendus dans
        //      l'équipe pour la cohérence du parcours.
        $agentUserIds = AgentProfile::query()
            ->where('agency_id', $agency->id)
            ->pluck('user_id');

        $adminUserIds = AgencyAdminProfile::query()
            ->where('agency_id', $agency->id)
            ->pluck('user_id');

        $publisherUserIds = Property::query()
            ->where('agency_id', $agency->id)
            ->publicPortfolio()
            ->distinct()
            ->pluck('user_id');

        $teamUserIds = $agentUserIds
            ->merge($adminUserIds)
            ->merge($publisherUserIds)
            ->filter()
            ->unique()
            ->values();

        $portfolioCounts = $teamUserIds->isEmpty()
            ? collect()
            : Property::query()
                ->where('agency_id', $agency->id)
                ->publicPortfolio()
                ->whereIn('user_id', $teamUserIds)
                ->selectRaw('user_id, COUNT(*) as cnt')
                ->groupBy('user_id')
                ->pluck('cnt', 'user_id');

        // TCK-573 — l'équipe mêle des professionnels et des propriétaires qui publient sous
        // l'enseigne (point 3 ci-dessus) : chacun y est présenté pour ce qu'il est.
        $roles = PublicProfileFacts::rolesPublics($teamUserIds->map(fn ($id) => (int) $id)->all());

        // …et « agent », sur la fiche d'une agence, veut dire agent DE CETTE AGENCE (reprise du
        // 2026-09-24). `rolesPublics()` ne connaît aucune agence : un agent ou un admin actif de
        // l'agence B qui publie ici, en bailleur, un bien sous l'enseigne A y était présenté en
        // agent, et compté dans `stats.agents`. Le rôle retenu est la CONJONCTION : la règle
        // publique, et un profil actif ici. (Un courtier était compté ici sans appartenir à
        // aucune agence ; le courtier a quitté le code, ADR-0030.)
        $professionnelsIci = $teamUserIds->isEmpty()
            ? collect()
            : AgentProfile::query()->active()->where('agency_id', $agency->id)->whereIn('user_id', $teamUserIds)->pluck('user_id')
                // TCK-1077 — l'admin d'un espace `individual` en est l'hôte, pas un agent.
                ->merge($agency->kind === AgencyKind::Standard
                    ? AgencyAdminProfile::query()->active()->where('agency_id', $agency->id)->whereIn('user_id', $teamUserIds)->pluck('user_id')
                    : collect())
                ->map(fn ($id) => (int) $id)
                ->flip();

        $agents = $teamUserIds->isEmpty()
            ? collect()
            : User::query()
                ->whereIn('id', $teamUserIds)
                ->where('status', UserStatus::Active)
                // TCK-2863 — `media` : l'avatar de chaque membre, chargé une fois.
                ->with(['media', 'agentProfiles' => fn ($q) => $q->where('agency_id', $agency->id)])
                ->get()
                ->map(function (User $u) use ($portfolioCounts, $roles, $professionnelsIci) {
                    $profile = $u->agentProfiles->first();

                    return [
                        'id' => $u->id,
                        // TCK-2519 — le slug au nom quand il est posé.
                        'slug' => $u->slugDeFiche(),
                        'full_name' => trim($u->first_name.' '.$u->last_name),
                        'public_role' => ($roles[(int) $u->id] ?? 'owner') === 'agent' && $professionnelsIci->has((int) $u->id)
                            ? 'agent'
                            : 'owner',
                        // Personal email of each team member is PII and was being
                        // exposed on an unauthenticated, slug-enumerable endpoint —
                        // a turnkey harvesting vector. Contact happens via the agency
                        // business email/phone below, not individual agents.
                        // TCK-2863 — `avatarUrl()` : `$u->avatar_url` n'existe pas et rendait toujours null.
                        'avatar_url' => $u->avatarUrl(),
                        'specialty' => $profile?->specialty,
                        'portfolio_count' => (int) ($portfolioCounts[$u->id] ?? 0),
                    ];
                })
                // TCK-2506 — « L'équipe » ne liste que les agents de CETTE agence : un particulier
                // qui lui confie son bien n'y paraît plus, et le bandeau (`stats.agents`) compte
                // exactement ce que la liste montre.
                ->filter(fn (array $membre) => $membre['public_role'] === 'agent')
                ->sortByDesc('portfolio_count')
                ->values();

        $reviewsQuery = Review::query()
            ->where('reviewable_type', Agency::class)
            ->where('reviewable_id', $agency->id)
            ->where('is_approved', true);

        $reviewsCount = (clone $reviewsQuery)->count();
        $reviewsAverage = $reviewsCount > 0
            ? round((float) (clone $reviewsQuery)->avg('rating'), 1)
            : null;
        $reviewsRecent = $reviewsCount > 0
            ? (clone $reviewsQuery)->with('author')->latest()->limit(6)->get()
            : collect();

        return $this->json([
            'data' => [
                'id' => $agency->id,
                'slug' => $agency->slug,
                // TCK-3022 — présent seulement quand l'adresse demandée est un ancien slug (même
                // contrat que l'agent, TCK-2519).
                ...($agency->slug !== $slug ? ['canonical_slug' => $agency->slug] : []),
                'name' => $agency->name,
                'description' => $agency->description,
                'license_number' => $agency->license_number,
                // TCK-1079 — comme `index()` : le badge de la fiche lit la même donnée que l'annuaire.
                'is_verified' => (bool) $agency->is_verified,
                // TCK-1076 — la collection `logo`, comme `index()` : `$agency->logo_url` n'existe pas.
                'logo_url' => $agency->getFirstMediaUrl('logo') ?: null,
                'email' => $agency->email,
                'phone' => $agency->phone,
                // TCK-2576 — le numéro WhatsApp DÉCLARÉ par l'agence, absent sinon : jamais `phone`
                // ni le numéro de son administrateur ({@see Agency::numeroWhatsAppPublic()}).
                ...(($whatsApp = $agency->numeroWhatsAppPublic()) !== null ? ['phone_whatsapp' => $whatsApp] : []),
                // P384.03 (TCK-4084) — un siège sans ville, ou une agence sans adresse : la ville où elle publie le plus.
                'city' => $agency->addresses->first()?->city ?? PublicProfileFacts::villePrincipale('agency_id', (int) $agency->id),
                // TCK-3033 (ADR-0141 § 7) — le profil Google Business, émis en `sameAs` par la fiche ; absent
                // sinon. Rejugé à la lecture : une valeur écrite hors de `AgencyUpdateRequest` ne sort pas.
                ...(ProfilGoogleBusiness::estAdmise($agency->google_business_url) ? ['google_business_url' => $agency->google_business_url] : []),
                // TCK-2518 — la vitrine. Tous facultatifs : `null` / `[]`, la fiche s'en passe sans trou.
                'tagline' => $agency->tagline,
                'highlights' => array_values($agency->highlights ?? []),
                'showcase' => PropertyResource::collection(app(AgencyShowcase::class)->showcase($agency))->toArray($request),
                'cover' => app(AgencyShowcase::class)->covers([$agency])[(int) $agency->id] ?? [],
                'leases_signed_this_month' => app(AgencyShowcase::class)->leasesSignedThisMonth([(int) $agency->id])[(int) $agency->id],
                'median_response_minutes' => $agency->median_response_minutes,
                'stats' => [
                    'rent_count' => $rentCount,
                    'sale_count' => $saleCount,
                    'cities' => $citiesCount,
                    // TCK-573 — les AGENTS, pas l'équipe : avant, les propriétaires qui publient
                    // sous l'enseigne y étaient comptés (Dakar Immo : 18 « agents », dont 11
                    // propriétaires — mesuré le 2026-09-24).
                    'agents' => $agents->where('public_role', 'agent')->count(),
                ],
                'agents' => $agents,
                'portfolio_count' => $portfolio->count(),
                'portfolio_total' => $portfolioTotal,
                'portfolio' => PropertyResource::collection($portfolio)->toArray($request),
                'reviews' => [
                    'average' => $reviewsAverage,
                    'count' => $reviewsCount,
                    'recent' => ReviewResource::collection($reviewsRecent)->toArray($request),
                ],
            ],
        ]);
    }

    /**
     * TCK-276 — paginated portfolio for the public agency page (load-more).
     */
    public function properties(PublicPortfolioRequest $request, string $slug)
    {
        $agency = Agency::query()
            ->where('slug', $slug)
            ->where('status', AgencyStatus::Active)
            ->where('kind', AgencyKind::Standard)
            // TCK-2937 (ADR-0125 § 5) — ni portefeuille public avant la première vérification.
            ->visibleInPublicDirectory()
            ->first();

        abort_if($agency === null, 404);

        $perPage = min(max((int) $request->input('per_page', 24), 1), 48);
        $contrat = $request->contractType();

        $properties = Property::query()
            ->where('agency_id', $agency->id)
            ->publicPortfolio()
            ->when($contrat !== null, fn (Builder $q) => $q->where('contract_type', $contrat))
            ->with('address', 'media')
            ->orderByDesc('published_at')
            ->orderByDesc('created_at')
            ->paginate($perPage);

        // TCK-1220 (P108.03) — l'enveloppe canonique `{ data, meta }`, et non celle de Laravel
        // (`links`, `meta.path`…), dont les URL portent l'hôte de la requête.
        return $this->paginated($properties, PropertyResource::collection($properties)->toArray($request));
    }
}
