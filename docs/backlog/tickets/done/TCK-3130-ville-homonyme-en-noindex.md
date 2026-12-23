---
id: TCK-3130
title: "La recherche d'une ville au nom partagé ne s'indexe plus"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-256--référencement-et-pages-de-lieu"
tags: [api, front, seo, lieux, pistes, adr-0141]
---

## Objectif utilisateur

Une personne qui cherche « Vélingara » dans un moteur arrive sur la page d'une ville précise, pas sur une liste
qui mêle deux villes du même nom.

## Contexte

Réf : **P256.05** du fichier de pistes. L'API n'a pas de page sous le slug nu d'une ville homonyme ; le front, qui
devinait ce slug, recevait un 404 et laissait `/properties?city=…` s'indexer à côté de `/places/velingara-kolda`.

## Décision du porteur (déléguée)

validé (délégué) — quand la ville retenue porte un nom partagé par plusieurs villes du référentiel, `/properties?city=…` (avec ou sans quartier, contrat ou type) passe en `noindex, follow`, sans redirection, et garde sa canonique et ses résultats ; l'API dit au front que le nom est partagé, le front ne le déduit pas d'un 404 : une ville hors référentiel et une panne de l'API gardent leur comportement actuel ; reste : une page de choix entre les villes du même nom

## Reste à faire

une page de choix entre les villes du même nom

## Contraintes strictes (métier)

- Aucune redirection ; la canonique et les résultats ne changent pas.
- Le front lit `shared_name` : il ne déduit rien du 404 de la page de lieu.

## Delta à produire

- [x] `SlugPublicDeLieu::nomPartage()`, sur les noms du référentiel, en cache dix minutes.
- [x] `GET /api/public/properties/cities` : `shared_name` par ville.
- [x] `nomDeVillePartage()` côté front, et `noindex, follow` dans `generateMetadata` de la liste.
- [x] Tests dans `PropertyCitiesTest`, `facettes.test.ts` et `metadata.test.ts`.

## Critères d'acceptation

- [x] AC1 — Deux villes du référentiel de même nom : `shared_name` vrai, avec ou sans accent dans l'annonce.
- [x] AC2 — Ville homonyme, avec ou sans quartier, contrat ou type : `noindex, follow`, canonique sur `/properties`.
- [x] AC3 — Ville hors référentiel, ou panne de l'API : aucun `robots`, comme avant.

## Hors périmètre

- Le « Reste à faire » ci-dessus.

## Notes d'implémentation

- Le signal est sur le domaine des villes, que la page lit déjà et garde une heure : aucune requête de plus. Dans
  le corps du 404 de `/public/places/{ville}`, il se serait perdu avec l'erreur.
- La comparaison se fait sur le nom replié, pas sur le slug : le slug du référentiel et celui de PHP divergent sur
  une apostrophe (`GeoReferentialLoader`).
- Ablations : repli des accents retiré → 1 rouge ; seuil « plus d'une ville » retiré → 1 rouge ;
  condition retirée de la page → 4 rouges.
