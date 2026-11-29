---
id: TCK-3026
title: "API des lieux : résolution par slug, compteurs, textes de lieu publiés, liste pour le sitemap"
status: done
phase: P1
family: back
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: [TCK-3027, TCK-3028, TCK-3031]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#137-placetext-"
    - "docs/models-spec.md#91-geoneighborhood-"
    - "docs/models-spec.md#90-geocity-"
tags: [seo, back, places, geo, decision-2026-11-28]
---
## Objectif utilisateur

Que le front puisse servir une page par ville et par quartier, construite sur le référentiel, avec ce qu'il faut pour
décider de son indexation ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 1, § 2, § 5).

## Contrat de données

- Migration `create_place_texts_table`, modèle `App\Models\PlaceText` (spec `PlaceText`), morph map `geo_city`,
  `geo_neighborhood`.
- Service `App\Services\Places\SlugPublicDeLieu` : slug public d'une ville (slug du référentiel, suffixé du slug de
  la région pour un homonyme — 3 cas sur 501 au 2026-11-28), d'un quartier (suffixé `-quartier` s'il vaut `rent`,
  `sale` ou `short-stay`) ; résolution inverse ; quartier fusionné → `canonical` vers la cible (`canonique()`).
- Service `App\Services\Places\CompteursDuLieu` : annonces en ligne par contrat (`rent` = période mensuelle,
  annuelle ou absente ; `short-stay` = journalière ou hebdomadaire ; `sale`) × type regroupé (`apartment` = apartment
  + studio, `room`, `house` = house + villa, `land`, `commercial` = office + shop), par le prédicat public
  (`scopePublic`), sur les adresses rattachées au référentiel.
- `GET /api/public/places/{city}` et `GET /api/public/places/{city}/{neighborhood}` :
  `PublicPlaceController@show` → nom, slugs, région, coordonnées, photo (ADR-0109), compteurs, `indexable` (texte
  publié OU ≥ 3 annonces) et `indexable_facets` (≥ 5 annonces), texte publié dans la langue de `Accept-Language`
  (repli `fr` ; jamais un brouillon), pour une ville ses quartiers avec compteurs, agences actives du lieu (au plus 12,
  agences `standard` vérifiées), `canonical` si fusionné ; 404 pour un lieu refusé ou en attente.
- `GET /api/public/places` : `PublicPlaceController@index` → tous les lieux et facettes indexables avec `lastmod`
  (max de `updated_at` du texte et des annonces), pour le sitemap.
- `PlaceTextResource` (sans `reviewed_by_id` au public : le nom affiché est `author_name` et le relecteur public).

## Contraintes strictes (métier)

- Un texte n'est servi que `published_at` non nul ; `published_at` exige `reviewed_by_id` (garde du modèle ou de son
  seul écrivain, et test).
- Pas de texte `wo` (wolof en pause) : la langue `wo` reçoit le texte `fr`.
- Les compteurs n'utilisent que le prédicat public partagé (ADR-0097), jamais une copie.
- Cache côté API raisonnable (comme `cities`) et invalidation quand un texte est publié.

## Delta à produire

- [ ] Migration, modèle, factory `PlaceTextFactory`, morph map.
- [ ] Les deux services, le contrôleur, les routes dans `routes/api/public.php`, les ressources.
- [ ] Tests `PublicPlaceTest` : homonyme suffixé ; quartier `rent` suffixé ; fusionné → canonical ; refusé → 404 ;
      seuils 3 / 5 ; brouillon jamais servi ; `wo` reçoit `fr` ; `short-stay` compte daily et weekly seulement.
- [ ] Fusion de quartiers (`GeoNeighborhoodModeration`) : le texte de la source passe à la cible qui n'en a pas dans
      cette langue (sur le patron de la photo) ; test.

## Critères d'acceptation

- [ ] AC1 — `GET /api/public/places/dakar/mermoz` rend les compteurs exacts d'un jeu de test connu, par contrat et type
      regroupé.
- [ ] AC2 — Un quartier sans annonce et avec un texte publié est `indexable: true` ; sans texte et avec 2 annonces,
      `false`.
- [ ] AC3 — Un texte avec `published_at` et sans relecteur ne peut pas exister (test qui tente de l'écrire).
- [ ] AC4 — `GET /api/public/places` ne liste aucune facette sous 5 annonces.

## Hors périmètre

- L'édition des textes (TCK-3027), les pages du front (TCK-3028), l'indice (TCK-3031).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Re-mesures du 2026-11-28 (base de dev) et ce qui différait du ticket :

- **Il n'existe AUCUNE morph map dans le dépôt** (`grep -rn morphMap app bootstrap config` : rien). En déclarer une
  globale changerait le `getMorphClass()` de `GeoNeighborhood` partout — `media.model_type` des photos (ADR-0109,
  1 ligne en dev), `deplacerLaPhoto`, le journal — et rendrait introuvables les lignes écrites sous le nom de classe,
  sans qu'aucun test ne rougisse (`RefreshDatabase` écrit et relit avec le même alias). Les alias `geo_city` /
  `geo_neighborhood` sont donc **propres à `PlaceText`** (`PlaceText::TYPES`, surcharge de
  `getActualClassNameForMorph`) : `$texte->place` se résout ; `with('place')` (chargement anticipé) non.
- Villes : **504** en base (et non 501), 3 slugs partagés (dinguiraye, missirah, velingara) — l'unicité n'est que par
  région (`geo_cities_region_slug_unique`). Table des slugs publics en cache 10 min.
- Biens publics : 147, dont 139 rattachés à une ville du référentiel et 109 à un quartier (`addresses.geo_city_id` /
  `geo_neighborhood_id`, canonisés par `GeoAddressCanonicalizer` au `saving` d'`Address`). Aucune adresse de bien ne
  pointe un quartier en attente, refusé ou fusionné. Aucun quartier ne porte le slug `rent`/`sale`/`short-stay`.
- `canonique()` ne refuse qu'une cible **refusée** : un quartier en attente non fusionné en ressort tel quel, et une
  fusion peut viser un quartier en attente. La page exige donc un quartier `approved` (et une cible `approved` pour
  `canonical`), sinon 404.
- « Période absente » : le crochet de `Property` la remplace par `monthly` ; le SQL la compte quand même en `rent`.
- Agences : `PublicAgencyController::agencesDeLAnnuaire()` (active, `standard`, visible) **et** `is_verified`, triées
  par annonces du portefeuille public dans le lieu puis par id ; aucun champ de contact.

Décisions :

- **Publié ⇒ relu, à deux étages** : le modèle refuse `published_at` sans `reviewed_by_id` (`LogicException`) ; la base
  refuse `published_at` sans `reviewed_at` (`place_texts_published_reviewed_check`). Le CHECK ne porte pas sur
  `reviewed_by_id`, qui est `nullOnDelete` : il interdirait la suppression définitive d'un relecteur.
- **Cache** : seuls les compteurs et les agences (5 min). Le texte se lit toujours en direct — l'invalidation à la
  publication l'est par construction. Pas de `cache.headers` : le corps varie avec `Accept-Language`.
- `total` et le total d'un contrat comptent tous les types (entrepôt compris) ; seules les facettes de type sont
  bornées aux cinq types regroupés. `photo` vaut `null` pour une ville (aucun média sur `GeoCity`).
- Un quartier fusionné rend 200 avec le corps de la cible et `canonical: {city, neighborhood}` (le front redirige).
- `index` : un lieu y figure s'il a un texte publié (toute langue) ou ≥ 3 annonces ; `text_locales` dit les langues
  publiées, le repli `fr` s'appliquant à `en` et `wo`.
- Fusion : un texte de la source dont la cible a déjà la langue reste sur la source fusionnée (plus servie, non perdue).
- Les deux routes sont une seule déclaration (`places/{city}/{neighborhood?}`, nom `public.places.show`).
