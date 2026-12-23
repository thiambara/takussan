<?php

use App\Http\Controllers\Public\PublicAgencyController;
use App\Http\Controllers\Public\PublicAgentController;
use App\Http\Controllers\Public\PublicMarketIndexController;
use App\Http\Controllers\Public\PublicPlaceController;
use App\Http\Controllers\Public\PublicPropertyAvailabilityController;
use App\Http\Controllers\Public\PublicPropertyController;
use App\Http\Controllers\Public\PublicPropertyDocumentController;
use App\Http\Controllers\Public\PublicPropertyTypeController;
use App\Http\Controllers\Public\PublicReviewController;
use App\Http\Controllers\Public\PublicSearchJournalController;
use App\Http\Controllers\Public\PublicSponsoredImpressionController;
use App\Http\Controllers\Public\PublicWebVitalController;
use Illuminate\Support\Facades\Route;

Route::prefix('public')->name('public.')->middleware('throttle:public-read')->group(function () {
    // TCK-1207 (P103.03) — noms et comptes de biens publics, sans appelant ni langue : cache
    // public de cinq minutes et `ETag`, comme les énumérations (`enums.php`).
    Route::get('property-types', [PublicPropertyTypeController::class, 'index'])
        ->middleware('cache.headers:public;max_age=300;etag')
        ->name('property-types.index');

    Route::get('properties', [PublicPropertyController::class, 'index'])
        ->name('properties.index');

    // TCK-341 — `etag` SEUL, délibérément : ni `public`, ni `max_age`.
    //
    // Ce que ça achète, mesuré : `search` est appelée depuis le NAVIGATEUR
    // (`takussan-web/src/hooks/useSearch.ts:218`, `useProperties.ts:66`), donc
    // `Cache-Control: no-cache` + `ETag` produit une revalidation réelle et un
    // 304 au rechargement. Ce que ça n'achète PAS, et le ticket l'affirmait :
    // un 304 N'ÉCONOMISE AUCUN CYCLE SERVEUR. `SetCacheHeaders::handle()`
    // appelle `$next($request)` D'ABORD : la recherche Meilisearch est jouée,
    // la ressource sérialisée, et c'est ce corps-là qui sert à calculer l'ETag
    // avant d'être jeté. Mesuré le 2026-08-21, 12 exécutions de chaque côté sur
    // `?per_page=20` (macOS, 8 cœurs, `load average` 6,26) : médiane 200 =
    // 67,2 ms, médiane 304 = 64,6 ms. L'écart de 2,6 ms est le temps d'écrire
    // 18 019 octets sur la boucle locale — c'est exactement ce que le 304
    // économise, et rien d'autre : des OCTETS (18 019 → 0), pas un calcul.
    // L'objectif du ticket — « ne pas la faire calculer deux fois » — décrit
    // donc un mécanisme qui n'existe pas ; il faudrait un cache applicatif
    // pour cela, et le ticket le range lui-même en hors périmètre.
    //
    // ⚠ Pourquoi PAS `public`, alors que `/api/search/suggest` le porte : le
    // corps de `search` varie avec l'APPELANT. `PropertySearchService` rend du
    // `PropertyResource`, et celui-ci émet `rejection_reason`, `submitted_at`,
    // `approved_at`, `rejected_at` dès que `$request->user() !== null` — ce qui
    // arrive sur cette route SANS `auth:sanctum`, parce que
    // `ResolveActiveProfile` propage délibérément un porteur Bearer au garde
    // par défaut sur tout `api/*` (TCK-179). Mesuré : mêmes paramètres, un
    // jeton Sanctum réel → 4 clés de plus. Un cache PARTAGÉ servirait donc la
    // variante authentifiée au visiteur suivant, et défairait en silence
    // exactement ce que TCK-335 venait de retirer. `cache.headers` ne sait pas
    // émettre de `Vary` ; sans `public`, il n'y a rien à faire varier.
    //
    // TCK-2569 — plus aucun comptage d'impression au service (le middleware `boost.impressions` de TCK-708
    // est retiré) : le navigateur déclare ce qu'il affiche, par `properties/sponsored-impressions`.
    Route::get('properties/search', [PublicPropertyController::class, 'search'])
        ->middleware('cache.headers:etag')
        ->name('properties.search');

    // TCK-247 — the whole homepage in one call. Literal segment: it MUST stay
    // above `properties/{slug}` or it is swallowed as a slug.
    Route::get('properties/discovery', [PublicPropertyController::class, 'discovery'])
        ->name('properties.discovery');

    // TCK-2569 (amendement d'ADR-0061 du 2026-11-16) — le navigateur déclare les emplacements
    // sponsorisés qu'il a réellement affichés (recherche et rangée vedette de l'accueil). Segment
    // littéral, au-dessus de `properties/{slug}` ; 204 toujours, rien n'y fuit.
    Route::post('properties/sponsored-impressions', PublicSponsoredImpressionController::class)
        ->middleware('throttle:public-sponsored-impressions')
        ->name('properties.sponsored-impressions');

    // TCK-431 — l'énumération du catalogue indexable pour `/sitemap.xml` du site public.
    // Segment littéral : elle DOIT rester au-dessus de `properties/{slug}`, sans quoi elle est
    // avalée comme un slug — c'est le piège que le commentaire de `discovery` signale déjà, et il
    // ne produit pas d'erreur, il produit un 404 sur une fiche nommée « sitemap ».
    //
    // Aucun `cache.headers` : le corps ne varie PAS avec l'appelant (ni `PropertyResource` ni
    // e-mail ici, seulement `slug` et `updated_at`), mais l'unique appelant est le SERVEUR Next,
    // dont le `fetch` est `no-store` par défaut sous Next 16 — il n'émettra jamais
    // d'`If-None-Match`. Un ETag ici ne servirait personne (même mesure que pour la fiche,
    // TCK-341).
    Route::get('properties/sitemap', [PublicPropertyController::class, 'sitemap'])
        ->name('properties.sitemap');

    // TCK-433 (passe 2) — le DOMAINE de la facette `city`. Jumeau de `property-types` : sans lui,
    // `?city=<n'importe quoi>` produisait une URL indexable et canonique d'elle-même, donc un
    // espace d'URL indexables non borné. Segment littéral : au-dessus de `properties/{slug}`.
    Route::get('properties/cities', [PublicPropertyController::class, 'cities'])
        ->name('properties.cities');

    // TCK-598 (V14) — le DOMAINE de la clé `location`, borné par ville. Segment littéral :
    // au-dessus de `properties/{slug}`.
    Route::get('properties/neighborhoods', [PublicPropertyController::class, 'neighborhoods'])
        ->name('properties.neighborhoods');

    // TCK-2498 — la répartition des prix de la liste (histogramme du budget). Le limiteur du groupe, celui de la
    // liste ; la réponse est en cache applicatif par jeu de filtres (`RepartitionDesPrix::TTL`). Segment littéral :
    // au-dessus de `properties/{slug}`.
    Route::get('properties/price-distribution', [PublicPropertyController::class, 'priceDistribution'])
        ->name('properties.price-distribution');

    Route::get('properties/compare', [PublicPropertyController::class, 'compare'])
        ->middleware('throttle:30,1,public-compare')
        ->name('properties.compare');

    Route::get('properties/by-ids', [PublicPropertyController::class, 'byIds'])
        ->middleware('throttle:60,1,public-by-ids')
        ->name('properties.by-ids');

    Route::get('properties/map', [PublicPropertyController::class, 'map'])
        ->middleware('throttle:60,1,public-map')
        ->name('properties.map');

    // TCK-341 refusait ici `public` et `etag`, pour trois raisons ; TCK-598 en a levé deux et
    // déplacé la troisième (ADR-0052) :
    //
    //   1. Le corps variait avec l'appelant (champs de modération, e-mail des collaborateurs,
    //      original signé). **Plus vrai** : sur une route `public.*`, `PropertyResource` rend le
    //      même corps à tout le monde, jeton du propriétaire compris
    //      (`PropertyCollaboratorsNotExposedTest`).
    //   2. `show()` écrivait (`views_count`). **Plus vrai** : elle ne compte plus rien ; la vue se
    //      compte par `POST properties/{slug}/view`, ci-dessous.
    //   3. Un ETag ne servirait à personne : la fiche est lue par le SERVEUR Next, dont le `fetch`
    //      n'émet pas d'`If-None-Match`. **Toujours vrai** — d'où l'absence de `cache.headers`.
    //      Le cache de la fiche vit côté front : cache de données de Next, étiqueté
    //      `property:{slug}`, invalidé par l'API (`RevalidatePublicPropertyPage`).
    Route::get('properties/{slug}', [PublicPropertyController::class, 'show'])
        ->name('properties.show');

    // TCK-545 — le fichier d'un document PUBLIÉ d'un bien. URL STABLE (elle vit dans la fiche
    // publique) : l'autorisation est l'état relu à chaque appel — bien public, document du bien,
    // `metadata.public` — puis une URL présignée de 5 min. Voir l'en-tête du contrôleur.
    Route::get('properties/{property}/documents/{document}/file', PublicPropertyDocumentController::class)
        // P187.05 (TCK-1851) — 18 chiffres au plus : l'action est typée `int`, et un identifiant
        // plus long (lu en flottant par PHP) rendait 500 au lieu du 404 de tout autre échec.
        ->where(['property' => '[0-9]{1,18}', 'document' => '[0-9]{1,18}'])
        ->name('properties.documents.file');

    // Reveals the owner's phone number — tighter limit than the group default
    // to curb bulk phone-number harvesting across enumerable slugs.
    Route::get('properties/{slug}/contact', [PublicPropertyController::class, 'contact'])
        ->middleware('throttle:20,10,public-contact')
        ->name('properties.contact');

    // TCK-596 §3B (ADR-0041) — les nuits occupées d'un bien public, pour le tunnel de réservation.
    // Des dates seulement : ni réservation, ni motif, ni source.
    Route::get('properties/{slug}/availability', PublicPropertyAvailabilityController::class)
        ->name('properties.availability');

    // TCK-598 — le compteur de vues, séparé de la lecture. Rend toujours 204. Limiteur dédié : un
    // rafraîchissement compulsif ne doit pas consommer le crédit de lecture du visiteur.
    Route::post('properties/{slug}/view', [PublicPropertyController::class, 'view'])
        ->middleware('throttle:public-view')
        ->name('properties.view');

    // TCK-598 (V10) — l'état d'un bien dont la fiche rend 404 : loué, vendu, retiré. 404
    // indiscernable d'un slug inconnu pour tout bien qui n'a jamais été une annonce publique.
    Route::get('properties/{slug}/status', [PublicPropertyController::class, 'status'])
        ->name('properties.status');

    Route::get('properties/{slug}/similar', [PublicPropertyController::class, 'similar'])
        ->name('properties.similar');

    Route::get('properties/{slug}/reviews', [PublicPropertyController::class, 'reviews'])
        ->name('properties.reviews');

    // TCK-180 — gate the property review form. Anonymous = always false.
    Route::get('properties/{slug}/review-eligibility', [PublicPropertyController::class, 'reviewEligibility'])
        ->name('properties.review-eligibility');

    Route::post('properties/{slug}/report', [PublicPropertyController::class, 'report'])
        ->middleware('throttle:public-report')
        ->name('properties.report');

    // TCK-597 — signaler un avis sans compte (même limiteur que le signalement d'annonce).
    Route::post('reviews/{review}/report', [PublicReviewController::class, 'report'])
        ->middleware('throttle:public-report')
        ->name('reviews.report');

    Route::post('properties/{slug}/visit-request', [PublicPropertyController::class, 'visitRequest'])
        ->middleware('throttle:public-visit-request')
        ->name('properties.visit-request');

    // TCK-1410 (ADR-0072) — `idempotent` après `throttle` : un rejeu compte pour un envoi au limiteur.
    Route::post('properties/{slug}/contact-lead', [PublicPropertyController::class, 'contactLead'])
        ->middleware(['throttle:public-contact-lead', 'idempotent'])
        ->name('properties.contact-lead');

    // ── TCK-590 ────────────────────────────────────────────────────────────────────────────
    // Les créneaux d'une journée, heure de Dakar. Lecture publique : le groupe porte déjà
    // `throttle:public-read`.
    Route::get('properties/{slug}/visit-slots', [PublicPropertyController::class, 'visitSlots'])
        ->name('properties.visit-slots');

    // Un clic WhatsApp / Appeler, compté sans identité. Limiteur DÉDIÉ : un compteur ne doit pas
    // consommer le crédit des demandes de contact, ni l'inverse.
    Route::post('properties/{slug}/contact-click', [PublicPropertyController::class, 'contactClick'])
        ->middleware('throttle:public-contact-click')
        ->name('properties.contact-click');
    // ── /TCK-590 ───────────────────────────────────────────────────────────────────────────

    Route::middleware('auth:sanctum')->group(function () {
        // TCK-1406 (ADR-0072) — réservation et offre d'achat rejouées sous la même clé : une seule.
        Route::post('properties/{slug}/booking-request', [PublicPropertyController::class, 'bookingRequest'])
            ->middleware('idempotent')
            ->name('properties.booking-request');

        // TCK-1408 (ADR-0072) — le message de la fiche rejoué sous la même clé ne s'écrit qu'une fois.
        Route::post('properties/{slug}/contact-message', [PublicPropertyController::class, 'contactMessage'])
            ->middleware('idempotent')
            ->name('properties.contact-message');

        // TCK-500 — jumelle EN LECTURE SEULE de `contact-message`. Le front la questionne au clic
        // sur « Envoyer un message » pour savoir s'il ouvre un fil existant (historique, champ
        // vide) ou un fil qui n'existe pas encore (brouillon pré-rempli). Segment littéral après
        // un `{slug}` : aucun risque d'être avalé, contrairement aux `properties/<mot>` du haut
        // de ce fichier.
        Route::get('properties/{slug}/conversation', [PublicPropertyController::class, 'conversation'])
            ->name('properties.conversation');
    });

    // TCK-436 — les deux INDEX de profils. Segments littéraux : ils DOIVENT rester au-dessus de
    // `agents/{slug}` et `agencies/{slug}`… ce qui est automatique ici, puisqu'ils n'ont AUCUN
    // segment après le nom de ressource. Le piège qui menace `properties/sitemap` et
    // `properties/discovery` — être avalé comme un slug — ne s'applique donc pas.
    //
    // Aucun `cache.headers`, pour la raison exacte de `properties/sitemap` : le corps ne varie pas
    // avec l'appelant (aucun champ de contact, aucune ressource sensible à `$request->user()`),
    // mais l'appelant est le SERVEUR Next, dont le `fetch` est `no-store` par défaut sous Next 16
    // — il n'émettra jamais d'`If-None-Match`. Un ETag ici ne servirait personne.
    Route::get('agencies', [PublicAgencyController::class, 'index'])
        ->name('agencies.index');

    Route::get('agents', [PublicAgentController::class, 'index'])
        ->name('agents.index');

    // TCK-177 — public agent / agency profile pages.
    Route::get('agents/{slug}', [PublicAgentController::class, 'show'])
        ->name('agents.show');

    // TCK-441 — contact ANONYME d'un agent. Meme regime que `properties/{slug}/contact-lead` :
    // pas de `auth:sanctum`, la barriere est le throttle. Il remplace le `mailto:` que la fiche
    // publiait a partir de l'adresse de CONNEXION de l'agent.
    Route::post('agents/{slug}/contact-lead', [PublicAgentController::class, 'contactLead'])
        ->middleware(['throttle:public-contact-lead', 'idempotent'])
        ->name('agents.contact-lead');

    Route::get('agents/{slug}/properties', [PublicAgentController::class, 'properties'])
        ->name('agents.properties');

    Route::get('agencies/{slug}', [PublicAgencyController::class, 'show'])
        ->name('agencies.show');

    Route::get('agencies/{slug}/properties', [PublicAgencyController::class, 'properties'])
        ->name('agencies.properties');

    // TCK-3026 (ADR-0141 § 1, § 2) — les pages de lieu : l'énumération indexable (sitemap), une ville,
    // un quartier. Slugs du référentiel bornés : minuscules, chiffres et tirets.
    Route::get('places', [PublicPlaceController::class, 'index'])
        ->name('places.index');

    Route::get('places/{city}/{neighborhood?}', [PublicPlaceController::class, 'show'])
        ->where(['city' => '[a-z0-9-]{1,200}', 'neighborhood' => '[a-z0-9-]{1,200}'])
        ->name('places.show');

    // TCK-3031 (ADR-0141 § 3) — l'indice des prix demandés : cases publiées seulement. Le corps ne varie ni avec
    // l'appelant ni avec la langue. Cinq minutes, comme `property-types` : une fusion de quartier retire ses
    // cases de l'indice à la lecture suivante ; l'historique et le CSV les gardent (TCK-3216). Un 404 (lieu inconnu)
    // sort en `no-cache, private` (mesuré, PublicMarketIndexTest).
    Route::get('market-index', [PublicMarketIndexController::class, 'index'])
        ->middleware('cache.headers:public;max_age=300;etag')
        ->name('market-index.index');

    Route::get('market-index/history', [PublicMarketIndexController::class, 'history'])
        ->middleware('cache.headers:public;max_age=300;etag')
        ->name('market-index.history');

    Route::get('market-index.csv', [PublicMarketIndexController::class, 'csv'])
        ->middleware('cache.headers:public;max_age=300;etag')
        ->name('market-index.csv');
});

// TCK-3025 (ADR-0141 § 6) — une mesure de Core Web Vitals d'un visiteur (balise `sendBeacon`). HORS du groupe
// ci-dessus : son `throttle:public-read` compterait chaque balise contre le budget de lecture du visiteur. Sans
// compte, sans identifiant stocké ; 204 toujours, 422 hors des listes fermées.
Route::post('public/web-vitals', [PublicWebVitalController::class, 'store'])
    ->middleware('throttle:public-web-vitals')
    ->name('public.web-vitals.store');

// TCK-3019 (ADR-0088 § 8) — le navigateur déclare la recherche qu'il a affichée (`meta.journal` de la recherche
// publique). HORS du groupe `public-read`, comme les Core Web Vitals : chaque recherche du navigateur compterait sinon
// deux fois contre le budget de lecture du visiteur. Aucune route `POST public/properties/{slug}` ne l'avale. 204
// toujours, rien n'y fuit.
Route::post('public/properties/search-journal', PublicSearchJournalController::class)
    ->middleware('throttle:public-search-journal')
    ->name('public.properties.search-journal');
