---
id: TCK-3265
title: "« Nouveau bail » depuis un bien ne boucle plus quand la lecture des biens échoue"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, baux, erreurs, pistes]
---

## Objectif utilisateur

Ouvrir « Nouveau bail » depuis un bien pendant une panne : lire l'erreur et réessayer, au lieu d'un squelette sans fin.

## Contexte

Réf : **P269.01** du fichier de pistes. Le parent et le formulaire lisaient la même clé : une lecture en échec, relancée au montage du formulaire, le démontait, et ainsi de suite (50 `GET /api/properties` en 7,6 s).

## Delta à produire

- [x] `EchecDeLecture` (`components/feedback`) et `lectureManquante` : l'échec d'un bloc dont la lecture n'a jamais rien rendu, « Réessayer » compris.
- [x] Bail ouvert avec `?property=` : le formulaire ne se monte qu'avec les biens lus.

## Critères d'acceptation

- [x] AC1 — En 403 et en 500, au plus deux `GET /api/properties`, et l'échec affiché.
- [x] AC2 — « Réessayer » monte le formulaire, le bien choisi.

## Hors périmètre

- Le même échec sans `?property=` : P269.11.

## Notes d'implémentation

- Ablation : 3 rouges sur 3 ; le troisième test met 71 s à rougir, la boucle saturant l'ordonnanceur. Un 403 dit le refus sans « Réessayer » (`ErreurDeLecture`).
