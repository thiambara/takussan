---
id: TCK-3228
title: "L'indice nomme les studios et rend la version de méthode des chiffres qu'il sert"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3218]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-266--indice-des-prix-demandés"
tags: [back, front, i18n, indice, pistes, adr-0141]
---

## Objectif utilisateur

Savoir que « appartement » comprend les studios, et par quelle version de la méthode un chiffre a été calculé.

## Contexte

Réf : **P266.08** du fichier de pistes.

Le type `apartment` réunit appartements et studios sans le dire. `meta.method_version` rendait la version du code : dès la
version 2 (TCK-3218), la page aurait annoncé v2 sur des chiffres figés en v1.

## Décision du porteur

> (1) la page de méthode et le libellé du type disent que les appartements comprennent les studios, en `fr` et `en` ; (2) le commentaire d'`IndiceDesPrix` est corrigé : un bien passé en privé garde `published_at` et reste compté ; (3) `meta.method_version` rend la version des cases servies, pas celle du code ; (4) l'historique reste une route pour les tiers, aucun écran neuf ; test : cases en version 1 et code en version 2 → `meta` dit 1

## Contraintes strictes (métier)

- Aucun changement de calcul.
- L'historique reste une route pour les tiers : aucun écran neuf.

## Delta à produire

- [x] `priceIndex.column.type.apartment` et `priceIndex.method.points.cells.body`, en `fr`, `en`, et `wo` (texte français).
- [x] `PublicMarketIndexController::meta()` : la version des cases servies.
- [x] Docblocks d'`IndiceDesPrix` (bien passé en privé) et du contrôleur (historique sans écran).
- [x] Tests dans `PublicMarketIndexTest`, `IndiceDesPrixTest`, `surface-de-l-indice.test.tsx`, `indice.test.ts`.

## Critères d'acceptation

- [x] AC1 — Cases en version 1, code en version 2 → `meta.method_version` vaut 1, sur l'indice, pour un lieu sans case ce mois-là, et sur l'historique.
- [x] AC2 — Rien de servi → la version en vigueur.
- [x] AC3 — Un bien passé en privé reste compté ; archivé ou dépublié, non.
- [x] AC4 — La colonne et la méthode nomment les studios, en `fr` et `en`.

## Hors périmètre

- La citation (« un appartement à Dakar »), que la décision ne cite pas.

## Notes d'implémentation

- L'historique peut mêler deux versions : `meta` rend la plus récente, chaque point porte la sienne.
- Le test du bien passé en privé était vert avant : il garde ce que le commentaire dit désormais.
- Deux ablations rougissent : la version du code dans `index()`, puis dans `history()`.
