---
id: TCK-3019
title: "Socle SEO : la liste et l'accueil en cache partagé, la photo de la fiche préchargée au bureau"
status: doing
phase: P1
family: full
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-29
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  adr:
    - "docs/adr/0088-le-journal-anonyme-des-recherches.md"
  models: []
tags: [seo, front, perf, cache, decision-2026-11-28]
---
## Objectif utilisateur

Qu'un visiteur, et un robot, reçoivent l'accueil, la liste et la fiche vite et sans que chaque passage d'un robot
coûte un appel à l'API ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § Contexte).

## Contrat de données

Endpoints existants : `GET /api/public/properties/search`, `GET /api/public/properties/discovery`. Lus côté serveur
par `rechercherBiensPublics` (`takussan-web/src/lib/queries/public-search.ts`) et `decouverteDeLAccueil`
(`…/public-discovery.ts`), qui appellent `apiFetch` **sans aucune option de cache** (vérifié le 2026-11-28), alors que la
fiche lit dans un cache étiqueté (ADR-0052, 300 s).

## Contraintes strictes (métier)

- Un appel partagé ne porte ni l'IP ni l'agent du visiteur (`options.partage`, TCK-598/TCK-792) : une réponse mise en
  cache pour tous ne doit dépendre d'aucun en-tête propre au visiteur. Vérifier ce que `search` et `discovery`
  personnalisent (impressions sponsorisées comptées par visiteur, `near_city`) avant de les partager — ce qui est
  personnel reste hors du cache.
- La langue fait partie de la clé de cache.
- Le repli « API en panne → `null` → le client reprend » (TCK-432) reste intact.

## Delta à produire

- [ ] Cache de données Next (durée courte, étiquette) sur la recherche publique et la découverte de l'accueil, aux
      conditions ci-dessus ; la durée est un choix argumenté dans les notes.
- [ ] La photo principale de la fiche est l'image prioritaire au bureau comme au téléphone (aujourd'hui seule la
      galerie du téléphone la précharge, `PropertyGalleryMosaic.tsx`).
- [ ] Tests : la clé de cache contient la langue ; un appel partagé ne transmet pas l'IP du visiteur ; la mosaïque du
      bureau marque sa première image prioritaire.

## Critères d'acceptation

- [ ] AC1 — Deux rendus successifs de `/fr/properties?city=Dakar` dans la durée du cache ne font qu'un appel à l'API
      (mesuré, par exemple par un compteur sur le serveur de test).
- [ ] AC2 — Les impressions sponsorisées restent comptées comme avant (aucune régression de TCK-792), prouvé par test.
- [ ] AC3 — Au bureau (1280), la première photo de la fiche est chargée avec la priorité haute (`fetchpriority` ou
      préchargement dans le `<head>`).

## Décision du porteur du 2026-11-29 — le navigateur déclare la recherche (Q12 (a))

Le relevé de la première passe (notes ci-dessous) a montré que l'URL de AC1 est journalisée, donc rendue pour le
visiteur. Le porteur a retenu l'option (a) : **le journal des recherches est alimenté par une déclaration du navigateur,
et l'API ne journalise plus au service** — [ADR-0088](../../../adr/0088-le-journal-anonyme-des-recherches.md) § 8,
amendé le 2026-11-29, qui fait foi (jeton signé, déclaration, ce qui ne change pas). Patron à suivre :
TCK-2569 (`PublicSponsoredImpressionController`, `components/boost/impressions-affichees.ts`).

### Delta de la seconde passe

- [ ] **API** — la réponse de `GET /api/public/properties/search` porte `meta.journal` (jeton signé) quand la recherche
      est journalisable, et **plus aucun appel à `SearchJournal::recordPublicSearch` au service**. Le jeton ne contient
      aucune donnée du visiteur : deux visiteurs reçoivent le même.
- [ ] **API** — `POST /api/public/properties/search-journal` (corps de formulaire `jeton=…`) : 204 toujours ; vérifie
      la signature et l'âge (borne argumentée dans les notes), écarte un robot déclaré (`RobotUserAgent`), journalise
      avec l'IP et l'agent de la déclaration. Limiteur dédié ; route rangée dans `PlatformAnyRouteExempt` (public) et dans
      les inventaires de routes.
- [ ] **Front** — le composant de la page 1 de la liste déclare le jeton une fois par document et par jeton
      (`keepalive`, sans identifiants), qu'il vienne de la graine du serveur ou d'un appel du client.
- [ ] **Front** — `rechercheJournalisee()` ne conditionne plus le partage : la liste avec critères structurés se met en
      cache partagé. Restent rendus pour le visiteur : la saisie libre et la position ou le cadre de carte (espace de clés
      sans borne et seau `throttle:public-read` du serveur front, raisons de la première passe).
- [ ] **Tests** — un jeton altéré, expiré ou d'une autre clé ne journalise rien et rend 204 ; un robot déclaré ne compte
      pas ; deux déclarations du même jeton depuis une même IP font un seul visiteur ; la recherche servie ne journalise
      plus ; la réponse partagée ne dépend d'aucun en-tête du visiteur. **Ablation** sur la vérification de signature et
      sur l'exclusion des robots.

### Critères de la seconde passe

- [x] AC1 (révisé) — Deux rendus successifs de `/fr/properties?city=Dakar` dans la durée du cache ne font qu'un appel à
      l'API, **mesuré au serveur** (compteur ou journal de requêtes de l'API locale), et chaque rendu affiché dans un
      navigateur produit une déclaration au journal.
- [ ] AC4 — Après la livraison, le journal compte une recherche visible dans la console exactement comme avant pour un
      visiteur humain, et rien pour un agent robot déclaré (test de bout en bout API).
- [ ] AC5 — `privacy.ts` ne change pas (rien de neuf n'est collecté) ; si l'implémentation le contredit, le dire
      dans les notes avant d'écrire.

## Hors périmètre

- Les pages de lieu (TCK-3028), qui suivront le même patron.
- Un cache HTTP de CDN devant le front.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

**Re-mesure des prémisses (2026-11-28)** :

- Confirmé : `rechercherBiensPublics` et `decouverteDeLAccueil` appelaient `apiFetch` sans option de cache ; la fiche
  lit en cache étiqueté 300 s ; seule `PropertyMobileGallery` est `priority`.
- **Différait — AC2 et la contrainte « impressions sponsorisées »** : plus rien n'est compté au service depuis TCK-2569
  (le middleware `boost.impressions` est retiré, le navigateur déclare ce qu'il a affiché par
  `POST /public/properties/sponsored-impressions`). Le cache ne peut donc pas régresser TCK-792 côté service ;
  la déclaration, elle, part du navigateur et ne passe pas par ces deux fonctions.
- **Différait — ce qui est réellement personnel dans `search`, et que le ticket ne nomme pas** : le **journal des
  recherches** (ADR-0088, `SearchJournal::recordPublicSearch`). Il compte le visiteur distinct par son IP et écarte les
  robots par leur agent, sur la page 1 avec saisie ou critère, hors `placements=false`, `agency`, `agent`,
  `published_after`. Le client reprend la graine du serveur sans rappeler l'API (`useSearch`, `requeteDejaServie`) :
  l'appel serveur est donc le SEUL qui alimente le journal. Partagé, il compterait une recherche par revalidation,
  depuis l'IP du serveur front, sous l'agent de Node (non robot : `RobotUserAgent` laisse compter un agent absent ou
  inconnu) — un robot y passerait pour un humain. `discovery` ne journalise rien et ne lit aucun jeton : rien de
  personnel.
- Confirmé : Next met les en-têtes de la requête dans la clé du cache de données (`generateCacheKey`,
  `node_modules/next/dist/server/lib/incremental-cache/index.js`) : `Accept-Language` y fait entrer la langue, et une IP
  l'y fragmenterait.

**Ce qui est fait** :

- `public-discovery.ts` : lecture partagée (`partage: true`), `next: { revalidate: 300, tags: ['decouverte-accueil'] }`.
  300 s = la durée que l'API déclare elle-même pour cette réponse (`s-maxage=300`).
- `public-search.ts` : partagée, `revalidate: 60`, étiquette `recherche-publique`, **seulement si**
  `rechercheMiseEnCommun()` : ni journalisée (`rechercheJournalisee()`, miroir de la règle de l'API), ni saisie libre,
  ni position ou cadre de carte (ceux-ci ouvriraient un espace de clés sans borne, et chaque appel partagé manqué compte
  dans l'unique seau `throttle:public-read` du serveur front, 90/min, que la fiche partage — ADR-0052 §5). Sinon, appel
  rendu pour le visiteur, comme avant. 60 s : la liste n'a pas d'invalidation signée, la durée EST le retard maximal
  d'un changement du catalogue ; une minute ne se voit pas et ramène un robot à un appel par minute, URL et langue.
  Partagées : la liste nue, les pages ≥ 2, les portefeuilles des fiches d'agence et d'agent, les nouveautés.
- `PropertyGalleryMosaic.tsx` : la première tuile pose un `ReactDOM.preload` `as: image`, `fetchPriority: 'high'`,
  `media: '(min-width: 768px)'`, avec le `srcset`/`sizes` que `getImageProps` calcule pour elle (même loader). Ni
  `priority` (son préchargement n'a pas de `media` : il redoublerait celui du téléphone, TCK-1088) ni `eager` (la
  mosaïque est rendue cachée sur téléphone, `hidden md:block`, et une image `eager` cachée est téléchargée).

**Critères** :

- AC1 — **non tenu pour l'URL citée, par construction** : `/fr/properties?city=Dakar` est une page 1 avec critère, donc
  journalisée, donc rendue pour le visiteur. Tenu pour les recherches non journalisées (prouvé par les options passées à
  `fetch`, pas par un compteur : l'API locale était éteinte, rien n'a été mesuré au serveur). À trancher par le porteur :
  (a) journal déclaré par le navigateur, comme TCK-2569 l'a fait pour les impressions (ticket API + front), après quoi
  `rechercheJournalisee` peut rendre `false` partout ; (b) ne partager que pour les robots déclarés ; (c) accepter la
  perte du journal.
- AC2 — rien n'est compté au service (cf. ci-dessus) ; les tests épinglent que la recherche journalisée transmet
  toujours l'IP et l'agent du visiteur.
- AC3 — prouvé par test (préchargement unique, photo 1, `fetchPriority: 'high'`, `media` au seuil `md`, même
  `srcset`/`sizes` que l'image affichée) ; non relevé dans un HTML servi (API locale éteinte).

**Tests** : `src/lib/queries/__tests__/cache-de-la-liste-et-de-l-accueil.test.ts` (neuf, 31 cas, dont la table miroir
de la règle du journal), `…/[slug]/components/__tests__/mosaique.prechargement-au-bureau.test.tsx` (neuf) ;
adaptés : `api.ip-du-visiteur.test.ts`, `api.agent-du-visiteur.test.ts` (l'accueil et la liste non journalisée passent
du côté « partagé »), `galeries.un-seul-priority.test.tsx` (le mock de `next/image` garde le vrai `getImageProps`).
Les tests de cache espionnent `fetch` directement, comme `api.ip-du-visiteur.test.ts` : le journal de `doublerLApi`
n'expose pas `init.next`, qui est ce qu'ils vérifient. Ablation : recherche jamais partagée → 6 rouges ; toujours
partagée → 6 rouges ; accueil sans `partage` → 1 rouge ; sans préchargement → 6 rouges ; sans `media` → 6 rouges.

**Reste connu, hors périmètre** : au bureau, la galerie du téléphone (`md:hidden`, `priority`, donc `eager` +
préchargement sans `media`) télécharge toujours sa photo en priorité haute, en concurrence avec celle de la mosaïque.
Préexistant ; le corriger revient sur la décision de TCK-1088 (préchargement du téléphone borné par
`(max-width: 767px)` et image non `eager`).

### Seconde passe (2026-12-01) — le navigateur déclare la recherche

**Re-mesure** : la recherche journalisait encore au service (`recordPublicSearch`, `defer`) ; le patron TCK-2569
était tel que décrit. Différait : les règles d'exclusion `agency`/`agent`/`published_after` vivaient dans le
contrôleur, pas dans `SearchJournal` ; une sonde du front était journalisée sans que personne ait cherché
(`usePeriodesCourtesOffertes`, `contract_type=rent&rent_period=…&per_page=1`, sans `placements=false`) : elle ne
déclare rien désormais, ce qui retire ce bruit du journal. Aucun autre appelant de la recherche ne perd de compte
(facettes, nouveautés, aperçu de l'orientation, portefeuilles : `placements=false`, `published_after`, `agency`/`agent`,
ou page ≥ 2 — déjà hors du journal).

**API** — `SearchJournal::token()` (la règle entière, exclusions du contrôleur comprises ; le filtre du § 3 est
`SearchJournal::prepare()`, partagé avec `record()` pour que `SearchJournalTest` éprouve toujours le chemin servi) rend
`<charge base64url>.<HMAC hex>` ; la charge `{v, q, c, n, t}` porte la saisie normalisée, les critères canoniques,
le total strict (0 si `widened`) et l'instant. HMAC par `AppKeyHmac::of()` (clé dédiée, domaine `journal-recherche|`),
vérifié par `hash_equals` AVANT tout décodage ; `all()` écarté (il accepterait des clés héritées). Le contrôleur pose
`meta.journal` et n'appelle plus rien au service. `recordDeclared()` : longueur ≤ 4096, signature, structure, âge,
puis `RobotUserAgent` sur l'agent de la déclaration, puis `write()` sur l'IP de la déclaration — même `query_key`
qu'avant (épinglé : une déclaration et un `record()` direct tombent sur une seule ligne). Route
`POST public/properties/search-journal` → `PublicSearchJournalController`, 204 toujours, **hors** du groupe
`public-read` (comme les Web Vitals : chaque recherche du navigateur compterait sinon deux fois contre le budget de
lecture du visiteur), limiteur `public-search-journal` 30/min par visiteur (préfixe propre). Rangée publique dans
`PlatformAnyRouteExempt`, `AucunGuardTokenTest`, `IpRateLimitKeyTest`. Rien dans `ValeursEnListe…` (pas de
paramètre d'URL, route POST).

- **Instant arrondi à la minute** : à la seconde, le corps changerait à chaque appel et l'`ETag` de la route
  (TCK-341) aussi ; deux visiteurs de la même minute reçoivent le même corps, jeton compris (épinglé).
- **Âge borné à 24 h, et non « durée du cache + temps d'une lecture »** (écart à la lettre d'ADR-0088 § 8) : le cache
  de données de Next est *stale-while-revalidate* — au premier visiteur après une période calme, il sert l'entrée
  périmée et la rafraîchit en arrière-plan (lu dans `node_modules/next/dist/server/lib/patch-fetch.js`, branche
  `entry.isStale` : `pendingRevalidates` lancé, `cachedFetchData = entry.value.data` rendu). Une recherche rare recevrait un jeton aussi vieux que la visite précédente
  et, sous une borne de quelques minutes, ne compterait **jamais** (exactement la longue traîne que lisent le Radar et
  la demande sans résultat). 24 h = l'horizon de l'empreinte du visiteur (§ 2) : un rejeu depuis la même IP le même
  jour ne fait pas un visiteur de plus, et un tiers aux nombreuses IP n'a pas besoin d'un vieux jeton (la recherche
  est publique). **Reste** : une recherche demandée moins d'une fois par jour, servie périmée, perd la déclaration
  de sa première visite après le calme. Un jeton futur (> 60 s) est refusé.

**Front** — `components/search/journal-de-recherche.ts` (`declarerRecherche`, `useDeclarationDeRecherche`) : un
`Set` au niveau du module (une fois par document et par jeton), `URLSearchParams` (`jeton=…`), `keepalive`,
`credentials: 'omit'`, réponse ignorée. `PropertiesDiscoveryPage` déclare `meta.journal` de la réponse affichée
(graine ou appel client ; rien en erreur). `SearchResult.meta.journal?` typé. `rechercheJournalisee()` et sa table
miroir sont retirées : `rechercheMiseEnCommun()` ne garde que la saisie libre et la géométrie hors du cache.
`privacy.ts` inchangé (AC5) : la déclaration collecte ce que la recherche collectait (IP et agent, au journal comme
avant), rien de neuf.

**Critères de la seconde passe** :

- AC1 (révisé) — **non coché : non mesuré au serveur.** Next n'a pas été lancé (règle du lot). Ce qui est prouvé :
  `city=Dakar` passe en `partage` avec `revalidate: 60` (test de cache), et la liste déclare le jeton de la graine
  sans rappeler la recherche (test du composant). Le compteur côté API et la déclaration dans un vrai navigateur
  restent à relever par la session.
- AC4 — prouvé de bout en bout API (`SearchJournalPublicSearchTest`, 12 cas) : recherche → `meta.journal` →
  déclaration → la même ligne qu'avant ; un robot déclaré ne compte rien. Sous la réserve « stale » ci-dessus.
- AC5 — tenu, `privacy.ts` non touché.

**Tests** : API `SearchJournalPublicSearchTest` réécrit (jeton faux/altéré/autre clé/tronqué/expiré/futur → 204 et
rien ; robot ; même IP = un visiteur ; servie ne journalise plus ; deux visiteurs = même corps ; même ligne
qu'avant) ; `PublicPropertyPublishedAfterTest` et `RecherchePubliqueParProfilTest` adaptés (absence de jeton,
puis déclaration). Front `journal-de-recherche.test.tsx` (neuf, harnais `rendre`/`doublerLApi`), test de cache et
`api.ip-du-visiteur` / `api.agent-du-visiteur` adaptés (la liste à critères passe du côté partagé, la saisie libre
reste rendue pour le visiteur). **Ablations** : signature non vérifiée → 1 rouge (jeton faux) ; exclusion des robots
retirée → 1 rouge (robot) ; déclaration retirée de la liste → 2 rouges ; déduplication par jeton retirée → 1 rouge.
filtre de non-fuite du § 3 retiré de `prepare()` →
1 rouge (saisie avec un numéro : aucun jeton). Restaurées par `cp`, md5 comparé.

## Reste sur dev

**La première passe est fusionnée** (PR #1729) : l'accueil et la liste non journalisée lisent un cache partagé, et la
photo de la fiche est préchargée au bureau (AC2, AC3). **AC1 reste ouvert** : une recherche journalisée (page 1 avec
critère, comme `/fr/properties?city=Dakar`) est encore rendue pour le visiteur, faute de quoi le journal compterait
le serveur du front. Le porteur a tranché le 2026-11-29 (Q12 (a)) : le navigateur déclarera la recherche au journal par
un jeton signé, et l'API ne journalisera plus au service ([ADR-0088](../../../adr/0088-le-journal-anonyme-des-recherches.md)
§ 8, amendement porté par la branche du lot 2 du référencement). C'est la seconde passe de ce ticket, qui reste `doing`
jusqu'à elle.

**Campagne navigateur (2026-12-01, session ; `./dev.sh`, front 3001, API 8002, compte des lignes de `php artisan serve`)** —
AC1 mesuré au serveur : `/fr/properties?city=Dakar` redirige désormais (301, TCK-3028) vers `/fr/places/dakar` ;
deux rendus de `/fr/places/dakar`, puis deux de `/fr/properties?city=Dakar&type=apartment` (qui reste servie) →
**un appel** à `/api/public/properties/search` chacun ; un troisième rendu aux en-têtes différents (cookie, langue,
agent) → toujours un. Dans Chrome : chaque chargement déclare (`search-journal`), le journal passe à `n=1 v=1` puis
`n=2 v=1` au rechargement ; un chargement sous agent Googlebot déclare et **ne compte pas**. Sous `next dev`, le
navigateur redemande la recherche (double effet de StrictMode : le premier passage consomme la graine) ; sous l'image
`standalone` (`next build`), **aucun** appel de recherche du navigateur, seule la déclaration part. La réponse au
navigateur est refusée par CORS en local (front sur 3001, `FRONTEND_URL` sur 3000) ; la requête simple part quand
même et compte.
