---
id: TCK-3639
title: "Police du navigateur agrandie : « Réduire la barre » reste dans la colonne de /app, et les types de biens se lisent dans les filtres de la recherche"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#2-domaines-applicatifs-transverses"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-307--police-du-navigateur-agrandie-et-zoom-de-200-"
tags: [front, accessibilite, menu, recherche, pistes]
---

## Objectif utilisateur

La personne qui agrandit la police de son navigateur garde tous les boutons du menu et lit les filtres en entier.

## Contexte

Réfs : **P307.03** et **P307.05** du fichier de pistes. Même cause : la largeur d'une colonne en pixels, un contenu qui suit la police. À 24 px, la bascule du menu passait sous la page. Dans les filtres, « Commerce » et « Complexe » se lisaient tous deux « Com… ». ADR-0107 § 4 écrit ces tailles en `rem` calculés.

## Delta à produire

- [x] Colonne de `/app` : `17rem`, rail `3.75rem` (272 et 60 px à 16 px).
- [x] Rail des filtres et son squelette de chargement : `17.5rem` (280 px à 16 px).

## Critères d'acceptation

- [x] AC1 — Aucune largeur en pixels sur ces colonnes.
- [x] AC2 — Rien ne change à 16 px.
- [x] AC3 — Le squelette garde la largeur du rail : pas de saut au chargement.

## Hors périmètre

- Les autres pistes de l'angle 307 (P307.04, P307.06).

## Notes d'implémentation

- `rem`, pas `max()` : ces seuils (`md`, `lg`) étant eux aussi en `rem`, la part de l'écran prise par une colonne ne dépasse jamais celle d'aujourd'hui.
- Un test en jsdom ne voit pas un libellé coupé : l'essai au navigateur de ces mêmes valeurs est celui du mesureur (2026-12-25), non rejoué ici.
- Tests écrits avant le correctif : 3 rouges pour la colonne, 1 pour le rail.
