---
id: TCK-3271
title: "« Ma journée » ne dit « Rien de prévu » que quand tout est lu"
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
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, journee, erreurs, pistes]
---

## Objectif utilisateur

Ne pas croire sa journée libre parce qu'une lecture a échoué.

## Contexte

Réf : **P269.04** du fichier de pistes. `libre` regardait `!isPending` et des comptes à zéro : une lecture en échec donnait les deux.

## Delta à produire

- [x] « Rien de prévu », « Journée libre » : seulement avec les quatre lectures du jour rendues.
- [x] « À régler » dit l'échec des comptes rendus et des demandes, avec « Réessayer », sans compte partiel.
- [x] Un jour de la semaine dont l'agenda ou les visites ne sont pas lus n'affiche rien, au lieu de « Libre ».

## Critères d'acceptation

- [x] AC1 — Tout en 500 : l'erreur, et aucun des textes « libre ».
- [x] AC2 — Une seule source en 500, le reste vide : « À régler » dit son échec et le relance.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- Un autre jour qu'aujourd'hui se lit dans l'agenda, plus dans les tâches : c'est l'échec de l'agenda qui s'y dit.
- Pendant le chargement, le sous-titre ne dit plus « Journée libre » non plus.
- Ablation : 4 rouges sur 4.
