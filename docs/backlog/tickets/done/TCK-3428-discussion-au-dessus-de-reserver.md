---
id: TCK-3428
title: "Fiche publique sur tablette : la discussion ouverte ne couvre plus « Réserver »"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, messagerie, fiche, responsive, pistes]
---

## Objectif utilisateur

Sur une tablette, un visiteur écrit à l'agent sans perdre le bouton « Réserver ».

## Contexte

Réf : **P288.09** du fichier de pistes. Sous `lg`, le lanceur est masqué sur le site public (TCK-2493) et sa place dans le dock part avec lui : le panneau se posait sur la barre basse de la fiche.

## Décision du porteur (déléguée)

> sur le site public de 768 à 1023 px, quand l'écran fait plus de 30 rem de haut, le panneau de discussion ouvert se pose au-dessus de la barre basse de la fiche, avec l'écart du dock flottant, même sans lanceur ; sa hauteur se réduit d'autant s'il le faut, pour que son en-tête et sa croix restent à l'écran ; le lanceur reste masqué, et rien ne change dès 1024 px ni sous 768 px ; test : panneau ouvert, son bas est au-dessus de la barre ; mesure au navigateur à 820 × 1180, 768 × 1024 et 960 × 600 ; reste : le téléphone couché (30 rem de haut ou moins), où ouvrir la messagerie en pleine page est à décider

## Contraintes strictes

- Le lanceur reste masqué ; rien ne change dès 1024 px ni sous 768 px.

## Delta à produire

- [x] Le panneau sans lanceur lit la place libre du dock, sans en réclamer.
- [x] Sa hauteur se borne à ce qui reste au-dessus.

## Critères d'acceptation

- [x] AC1 — À 820 × 1180, 768 × 1024 et 960 × 600, le bas du panneau est au-dessus de la barre, sa croix à l'écran.
- [x] AC2 — À 1024 × 768, 1440 × 900 et sur un écran de 30 rem de haut ou moins, rien ne change.
- [x] AC3 — La pastille du comparateur ne bouge pas quand le panneau s'ouvre.

## Reste à faire

le téléphone couché (30 rem de haut ou moins), où ouvrir la messagerie en pleine page est à décider

## Hors périmètre

- La messagerie hors du site public.

## Notes d'implémentation

- Un créneau de hauteur nulle aurait ajouté un écart de 3 mm sous la pastille voisine : d'où une lecture du dock sans inscription (`useBasLibreDuDock`).
- Ablation : la borne de hauteur (2 rouges), la nouvelle position (4), le créneau rendu au lanceur masqué (6).
