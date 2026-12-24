---
id: TCK-3416
title: "Police du navigateur agrandie : la vue carte garde son retour à la liste et ses filtres"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3414]
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, recherche, carte, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Un visiteur qui a agrandi la police de son navigateur passe de la carte à la liste et change ses filtres sans recharger la page.

## Contexte

Réf : **P288.02** du fichier de pistes, même cause que P288.01. Sous `lg`, la pastille « Filtres · Liste » est la seule sortie de la vue carte (TCK-552, TCK-553), et elle ne se rendait que sous 1024 pixels.

## Contraintes strictes

- Rien ne change à la police d'usine (16 px).

## Delta à produire

- [x] Le seuil `lg` de la page de recherche et de la pastille en `rem`.
- [x] Les deux fichiers sortent de la dette de la garde de TCK-3414.

## Critères d'acceptation

- [x] AC1 — À 20 px de police et 1180 de large, en vue carte, la pastille offre « Filtres » et « Liste », et « Liste » ramène à la liste.
- [x] AC2 — La carte se cale alors sous l'en-tête mesuré, pas sur la hauteur de repli.
- [x] AC3 — À 24 px, la pastille est là à 1440 px de large, plus à 1536.

## Hors périmètre

- Le seuil du rail des filtres (`FilterSidebar`) : il ne décide que du chargement du référentiel, et reste dans la dette nommée.

## Notes d'implémentation

- Ablation : les deux seuils rendus en pixels, 2 tests de comportement rouges, et la garde de TCK-3414.
