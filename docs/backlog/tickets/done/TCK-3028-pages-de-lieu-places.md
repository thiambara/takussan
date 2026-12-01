---
id: TCK-3028
title: "Pages de lieu /places : ville, quartier, contrat, type — indexation à seuil et redirection des anciennes URL"
status: done
phase: P1
family: front
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-12-01
depends_on: [TCK-3020, TCK-3021, TCK-3023, TCK-3026]
blocks: [TCK-3032]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, places, decision-2026-11-28]
---
## Objectif utilisateur

Que quelqu'un qui cherche « appartement à louer Mermoz » arrive sur une page qui parle de Mermoz — son texte, ses
prix, ses annonces, ses agences — et puisse y rester pour chercher ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 1, § 2).

## Contrat de données

Endpoints de TCK-3026 (`/api/public/places/…`), recherche publique existante pour les annonces du lieu, indice de
TCK-3031 quand il existe (bloc absent sinon), constructeurs JSON-LD de TCK-3020, générateur d'images de TCK-3023.

## Direction UX / Artistique

**Maquettes retenues par le porteur le 2026-11-29** (Q13, Q14), qui font foi (ADR-0106) :

- **Quartier — A, « Le guide d'abord »** (`quartier.tsx`, `QuartierA`, route de maquette `quartier/a`) : le texte signé
  et la photo ouvrent la page ; compteurs et indice dans une colonne à côté (au bureau) ; les annonces ensuite. Au
  téléphone, le texte se replie sous « Lire la suite ». Ses **trois états** sont à tenir : complet, sans annonce
  (texte seul), indice non publiable.
- **Ville — A, « Le guide d'abord, quartiers en tuiles »** (`ville.tsx`, `VilleA`, `ville/a`) : dérivée du quartier A ;
  texte et indice en tête, puis la grille des quartiers en tuiles photo (annonces, loyer d'un 2 chambres quand
  l'indice le publie). États : complet, indice non publiable.

Les maquettes sont **locales, hors git** (`.git/info/exclude`) : sur le poste du porteur, `takussan-web/src/app/[locale]/(public)/playground/maquettes-seo/`, servies sous
`/fr/playground/maquettes-seo/<page>/<approche>?vue=double` (téléphone 390 et bureau côte à côte). Elles sont la
référence de fidélité, relevée à 360 et 1280 ; leur code n'est **jamais copié tel quel** (textes en dur, données
fictives) : le gabarit passe par next-intl, les primitives du design system et les données réelles.

Intention : une page de lieu est d'abord un guide du lieu, puis une liste ; au téléphone, le texte se replie sous un
« Lire la suite » pour laisser les annonces au premier écran ; les compteurs mènent aux déclinaisons par contrat et
type.

## Contraintes strictes (métier)

- Chemins : `/{langue}/places/{ville}[/{quartier}][/{contrat}[/{type}]]`, segments en anglais ; un segment
  inconnu = 404 ; un quartier fusionné = 301 vers sa cible.
- Indexation : page de lieu `index` si `indexable`, page à facettes si `indexable_facets` la contient ; sinon
  `noindex, follow`, absente du sitemap. Canonique sans paramètre de pagination ou de tri hors de la page 1 comme
  aujourd'hui sur `/properties`.
- Anciennes URL : `/properties?city=…[&location=…][&contract_type=…][&type=…]` sans autre filtre → 301 vers le
  chemin ; avec d'autres filtres → reste, `noindex`, canonique vers le chemin du lieu. Les liens internes (fil
  d'Ariane de la fiche, tuiles de quartier de l'accueil, `QuartiersDeLaVille`) visent les nouveaux chemins.
- `hreflang` des trois langues (l'interface est traduite) ; sous `/wo`, le texte du lieu s'affiche en français.
- Rendu serveur complet (annonces dans le HTML), cache de données comme TCK-3019.
- Les gardes existantes (`sitemap-couverture`, `canonique-de-chaque-page`, `noindex-des-passages-interdits`)
  couvrent les nouvelles routes.

## Delta à produire

- [x] Routes et gabarit des pages de lieu ; JSON-LD (`Place`, `BreadcrumbList`, `ItemList`) ; image de partage.
- [x] Redirections des anciennes URL ; mise à jour des liens internes.
- [x] Sitemap des lieux branché sur `GET /api/public/places`.
- [x] Tests : chaque forme de chemin ; 404 sur segment inconnu ; 301 fusion et ancienne URL ; `noindex` sous les
      seuils ; texte `fr` sous `/wo` ; gardes étendues.

## Critères d'acceptation

- [x] AC1 — `/fr/properties?city=Dakar&location=Mermoz` rend 301 vers `/fr/places/dakar/mermoz`.
- [x] AC2 — `/fr/places/dakar/mermoz/rent/apartment` avec 4 annonces est `noindex` et absente du sitemap ; avec 5, elle
      est indexable et présente.
- [x] AC3 — Le HTML servi sans JavaScript contient le texte du lieu et les annonces.
- [x] AC4 — Les gardes de couverture du sitemap et de canonique sont vertes et parcourent les routes `/places`.

## Hors périmètre

- Le bloc de l'indice au-delà de son emplacement (TCK-3032).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Livré le 2026-12-01, front seul (l'API de TCK-3026 n'est pas modifiée).

- **Quatre dossiers de route imbriqués, pas un fourre-tout** : `places/[city]`, `[s1]`, `[s2]`, `[s3]`, chacun une
  `page.tsx` mince (`export default PageDuLieu`, `generateMetadata` littéral) et une `opengraph-image.tsx`. Next
  refuse `opengraph-image` sous un `[...segments]` (« catch-all must be the last part »). La forme du chemin se lit
  dans `lireCheminDeLieu` (`src/lib/places/lieux.ts`) : une forme inconnue est un 404 sans appel à l'API.
- **Le seuil d'indexation n'est jamais recopié** : `pageIndexable` lit `indexable` et `indexable_facets` de
  l'API ; le sitemap énumère `GET /api/public/places`. La source garde son nom `quartiers-et-villes` (le fichier
  `/sitemap-quartiers-et-villes.xml` et son dossier de route restent), et remplace les pages de ville et de
  quartier de la liste (TCK-598).
- **La 301 se fait dans le proxy, pas dans la page.** Seul le proxy rend un 301 littéral (`permanentRedirect`
  rend un 308). Il intervient avant le rendu, donc sans rendre la liste pour rien. Il ne redirige que les
  **documents** (`estUnDocument` : ni RSC ni préchargement), pour que les filtres de la recherche, en navigation
  client, ne soient jamais arrachés à `/properties`. Il ne redirige que si la requête désigne exactement un lieu
  (`ancienLieuRedirigeable` : `city`, `location`, `contract_type`, `type` regroupable, rien d'autre). Le slug est
  confirmé par le nom que l'API rend, avec une échéance de 2 s, et toute panne laisse servir l'ancienne URL. Un
  quartier fusionné rend aussi 301 depuis le proxy ; la page garde un `permanentRedirect` de secours pour la
  navigation client. Une ancienne URL avec un autre filtre reste servie, `noindex`, et prend la page de lieu pour
  canonique.
- **`placements=false`** sur la recherche des annonces d'un lieu. L'API ne journalise pas la recherche, et la
  rend éligible au cache partagé de TCK-3019. Une page de lieu ne porte donc aucun emplacement sponsorisé.
- **La liste d'une page de lieu contient exactement les biens que son compteur compte** (suite, 2026-12-01). Re-mesuré :
  l'écart n'était pas seulement la période. `/rent` lisait `contract_type=rent` (séjours courts compris),
  `/short-stay` `rent_period=daily` (hebdomadaires manqués) ; mais le LIEU aussi divergeait : le compteur
  (`CompteursDuLieu`) compte par `addresses.geo_city_id` / `geo_neighborhood_id`, la liste filtrait par le texte
  (`city = Dakar`, `location` qui ajoute les quartiers en texte libre) — une adresse non rattachée ou une ville
  homonyme d'une autre région entrait dans la liste sans entrer au compteur. La recherche publique prend donc trois
  paramètres, que seule la page de lieu écrit : `place_city` et `place_neighborhood` (slugs PUBLICS, regex
  `[a-z0-9-]{1,200}`, résolus par `SlugPublicDeLieu` vers `geo_city_id` / `geo_neighborhood_id` ; inconnu → liste
  vide, jamais le catalogue), et `place_contract` (`in:` les clés de `CompteursDuLieu::contrats()`). **Pas
  `rent_period` en liste** : `/rent` admet la période ABSENTE, qu'une liste de valeurs ne dit pas. Le contrat a
  UNE définition (`CompteursDuLieu::definitions()`), rendue en SQL pour le compteur et en filtre Meilisearch pour la
  liste. `geo_city_id` entre au document indexé et aux `filterableAttributes` : l'empreinte `.search-shape` change,
  `release.sh` synchronise les réglages et réimporte seul (aucune action humaine). Les trois clés sont « propres à
  la liste » (`MapPublicPropertyRequest::CLES_PROPRES_A_LA_LISTE` et son miroir front) et hors panneau
  (`search-filters.parity.test.ts`). Preuve : `tests/Feature/Places/ListeEtCompteurDuLieuTest.php` compare, pour un
  jeu discriminant (période absente, chaque période, vente, entrepôt, hors ligne, adresses libres aux mêmes noms,
  homonyme), les identifiants listés de 15 facettes (ville et quartier) au compteur ; ablations : sans le bras
  « période absente » → rouge `mermoz:rent` ; filtre par noms au lieu des identifiants → rouge `mermoz:`.
- **Le slug du lieu vient de l'API là où elle le connaît.** La fiche publique (`public.properties.show` seule, pas
  en liste) rend `location.place = {city, neighborhood}` (`SlugPublicDeLieu::deLAdresse` : homonyme suffixé,
  quartier fusionné → sa cible, en attente ou libre → `null`) ; le fil d'Ariane passe par `resoudreLieuDuBien` :
  slugs d'abord, noms seulement pour une adresse sans ville rattachée. **Restent devinés puis confirmés**, et c'est
  voulu : ce qui n'arrive que comme NOM — l'ancienne URL `/properties?city=…` (proxy 301), `QuartiersDeLaVille`
  (la ville vient de l'URL de la liste), et les tuiles de l'accueil (`near.city` de la découverte est un texte, et
  le domaine `/public/properties/neighborhoods` regroupe des textes — relu : `groupByRaw('trim(addresses.neighborhood)')`, la photo jointe au référentiel par le NOM —, pas des identifiants : y ajouter un
  slug demanderait de regrouper par identifiant, hors de ce ticket).
- **Guides liés** (TCK-3029/3030) : sur la page du lieu (pas les facettes, comme les agences), quatre cartes au
  plus (`CarteDeGuide`), ceux dont `related.places` vise ce lieu puis sa ville, le plus récent d'abord
  (`src/lib/places/guides-du-lieu.ts`) ; en `fr` et `en` seulement — sous `/wo`, aucun bloc.
- Les liens internes : le fil d'Ariane de la fiche, les tuiles de quartier de l'accueil (et « voir tout ») et
  `QuartiersDeLaVille` visent `/places/…`, seulement vers une page que l'API déclare indexable.
- L'indice des prix n'est qu'un emplacement (`data-emplacement="indice"`) ; TCK-3032 le remplira.
- **Gardes** : 4 routes dans `ROUTES_DYNAMIQUES_PUBLIQUES` ; `sitemap-couverture` passe de 26 à 30 pages et de 8
  à 12 routes dynamiques. `noindex-des-passages-interdits` n'est pas concerné : `/places` n'est pas un passage
  fermé aux robots. Une assertion le dit (`src/lib/places/__tests__/lieux.test.ts`).

- **Agences actives, chapô et photos — les trois écarts de la campagne au navigateur (2026-12-01).** Re-mesuré :
  le code rendait déjà les trois blocs ; c'étaient les DONNÉES, et un filtre. (1) **Agences** : `agencesDu()`
  ajoutait `is_verified = true` à `agencesDeLAnnuaire()` (TCK-3026) ; en base de dev, 3 agences de l'annuaire
  publient à Dakar, aucune vérifiée → bloc absent. L'agent avait fait de la vérification un simple champ ; **la session
  a rétabli le filtre de TCK-3026** (une page d'entrée depuis les moteurs ne met en avant que des agences vérifiées ;
  le bloc vide en dev est l'état juste) et gardé `is_verified` dans la réponse pour l'écusson ; clé de cache
  `places:agencies:v2:…` (la forme a changé). Preuves : `PublicPlaceTest::test_les_agences_du_lieu` (non vérifiée
  ABSENTE ; ablation du filtre → rouge) et
  `test_les_agences_du_lieu_ne_laissent_rien_fuir` (suspendue, individuelle, libre-service non vérifiée, biens
  privés/de test/brouillons, autre quartier ; liste blanche des clés ; ni e-mail ni téléphone) ; agences de la fabrique forcées vérifiées pour que chacune soit écartée par sa cause ; ablations :
  `Agency::query()` au lieu de l'annuaire → rouge ; `publicPortfolio()` retiré → rouge (5 ≠ 2) ; front, écusson
  inconditionnel → rouge. (2) **Chapô** : `place_texts` était VIDE ; rien à coder. (3) **Photos** : la seule source
  réelle est la photo du quartier (ADR-0109, `cover_url`), déjà branchée ; seule Almadies en a une en dev. Une ville
  n'a aucun média (`GeoCity`) : pas de photo de tête, et la page n'en invente pas. La photo d'un bien n'est pas prise
  pour celle du lieu. Repli des tuiles : le motif bogolan de `TuileDeQuartier` (accueil) au lieu d'un aplat beige.

**Décisions du porteur (2026-12-01)** — (1) les agences d'une page de lieu restent les seules agences VÉRIFIÉES
(filtre de TCK-3026, gardé par `PublicPlaceTest::test_les_agences_du_lieu`) ; (2) la photo de tête d'une VILLE
(aucun média sur `GeoCity` aujourd'hui) attend que le porteur soit prêt à en poser : amendement d'ADR-0109 et ticket
s'écrivent à ce moment-là, pas avant — un bloc sans photo à poser resterait vide.

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1732)** — AC1 : `proxy.lieux.test.ts` « AC1 » et mesuré au serveur de dev (`301 → /fr/places/dakar/mermoz`) ; AC2 : `PageDuLieu.test.tsx` (4 annonces → `noindex`, 5 → indexable), l'absence du sitemap découle du même `indexable_facets` de l'API ; AC3 : HTML servi de `/fr/places/dakar` par curl (25 `<article`, texte du lieu) ; AC4 : `sitemap-couverture.test.ts` et la garde de canonique, joués par la CI de la PR #1732 (fusionnée sur vert seulement). Décisions du porteur tenues : photo de ville différée, agences vérifiées seulement.
