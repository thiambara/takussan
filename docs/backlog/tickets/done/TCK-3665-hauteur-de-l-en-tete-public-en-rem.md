---
id: TCK-3665
title: "Police du navigateur agrandie : ce qui colle sous l'en-tête du site reste visible"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-307--police-du-navigateur-agrandie-et-zoom-de-200-"
tags: [front, accessibilite, navigation, pistes]
---

## Objectif utilisateur

La personne qui agrandit la police de son navigateur lit en entier la barre de lecture, les onglets d'une fiche et la recherche, sans que l'en-tête du site les couvre.

## Contexte

Réf : **P307.04** du fichier de pistes. La hauteur de l'en-tête était recopiée en pixels dans chaque page qui colle dessous (69, 49, 136, 53), alors que l'en-tête suit la police : 103 px à 24 px. ADR-0107 § 4 écrit ces tailles en `rem` calculés.

## Delta à produire

- [x] Une hauteur par état de l'en-tête, dans `globals.css`, lue par la cale, la barre de lecture, l'index des professionnels, la recherche et les onglets d'une fiche, le comparateur, la pastille d'actualisation et la liste des biens.
- [x] Garde : aucun `top-[Npx]` ni `scroll-mt-[Npx]` dans les sources.

## Critères d'acceptation

- [x] AC1 — À 16, 20 et 24 px de police, la cale a la hauteur de l'en-tête, de chaque côté de `lg`.
- [x] AC2 — Rien ne change à 16 px.

## Hors périmètre

- P307.06 (textes en pixels).
- Le seuil de lecture en pixels de `SuiviDeLecture` (`SEUIL_PX`).

## Notes d'implémentation

- Au bureau, la hauteur n'est pas proportionnelle : les pilules font 52 px, et les boutons de droite (`mt-1.5` et `size-10`) ne la dépassent qu'au-delà d'une police de 20 px. D'où le `max()`. Une simple conversion en `rem` aurait été fausse à 20 px.
- Relevé au navigateur avant et après (vraies pages, `next dev`, API factice, 2026-12-25) — en-tête / cale : 390 à 16 px 69/69 ; 1366 à 24 px 103/69 → 103/103 ; 1600 à 24 px 95,5/85,4 → 95,5/95,5 ; liste des biens, 1600 à 24 px 154/136 → 154/163. La cale de découverte garde ses 9 px d'air.
- Quatre fichiers hors de la piste portaient la même forme et passent sous la garde : `OngletsDeFiche`, `PropertiesDiscoveryPage`, et la colonne collante des fiches d'agent et d'agence (`96px` → `6rem`).
- Ablation : une barre remise à 69 px et le `max()` retiré → 3 rouges.
- `next dev` a servi une feuille périmée après l'édition de `globals.css` (jetons absents, cale à 0) : relancer sans `.next` avant de croire un relevé.
