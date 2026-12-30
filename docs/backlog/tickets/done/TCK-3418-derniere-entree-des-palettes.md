---
id: TCK-3418
title: "Téléphone couché : la palette « Aller à » défile jusqu'à sa dernière page"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, navigation, responsive, pistes]
---

## Objectif utilisateur

Au téléphone couché, on atteint toutes les pages proposées par « Aller à ».

## Contexte

Réf : **P288.03** du fichier de pistes. Dès `md`, la fenêtre de la palette est bornée à l'écran, mais sa liste ne rétrécissait pas : la dernière page et le pied étaient rognés, même en bout de défilement.

## Contraintes strictes

- Rien ne change quand la hauteur suffit.

## Delta à produire

- [x] La liste rétrécit sous la borne de la fenêtre, dans la palette de `/app` et dans celle de la console.

## Critères d'acceptation

- [x] AC1 — À 844 × 390 et 932 × 430, la dernière entrée et le pied sont dans la fenêtre, dans les deux palettes.
- [x] AC2 — À 820 × 1180 et 1440 × 900, les hauteurs sont celles d'avant.

## Hors périmètre

- La hauteur prise par les barres au téléphone couché (P288.07, P288.10).

## Notes d'implémentation

- jsdom ne calcule aucune hauteur : le test garde la déclaration. La mesure vient d'un banc hors du dépôt (classes lues dans les deux fichiers, CSS compilé du dépôt, Chrome sans fenêtre, 20 lignes factices).
- À 844 × 390, bas de la dernière entrée pour une fenêtre qui finit à 358 : `/app` 391 → 316, console 375 → 313. Aux deux grandes tailles, aucun écart.
- Ablation : `md:flex-none` rendu aux deux listes, 2 rouges.
