---
id: TCK-3420
title: "Tablette : toucher à côté d'une bulle n'ouvre plus « Noter un engagement »"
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
    - "docs/features.md#17-communication--messagerie"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, messagerie, tactile, pistes]
---

## Objectif utilisateur

Sur une tablette, on touche le fil sans ouvrir un formulaire qu'on n'a pas demandé.

## Contexte

Réf : **P288.04** du fichier de pistes. Le bouton du survol (TCK-2972) restait touchable à l'opacité 0. Au doigt, le geste prévu est l'appui long.

## Contraintes strictes

- Le survol à la souris, le clavier (tablette comprise) et l'appui long ne changent pas.

## Delta à produire

- [x] Le bouton ne reçoit le pointeur que lorsqu'il est visible : au survol de la bulle et au focus clavier.

## Critères d'acceptation

- [x] AC1 — Invisible, le bouton ne reçoit pas le toucher.
- [x] AC2 — Au survol et au focus clavier, il le reçoit ; il reste dans l'ordre de tabulation.

## Hors périmètre

- Un nouveau geste au doigt.

## Notes d'implémentation

- Pas de `tactile:hidden` : il retirerait aussi le bouton au clavier d'une tablette.
- jsdom n'applique pas ces classes : le test garde la déclaration. Le toucher réel a été essayé au banc par le mesureur, avec la même règle.
- Ablation : `pointer-events-none` retiré, 1 rouge.
