---
id: TCK-3960
title: "Sans compte, une panne du catalogue d'équipements ne fait plus perdre les équipements choisis"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3382]
blocks: [TCK-3962]
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, publication, amenities, pistes]
---

## Objectif utilisateur

Une personne qui publie sans compte garde les équipements qu'elle a choisis quand leur liste ne se charge pas, et l'écran lui dit la panne.

## Contexte

Réf : **P344.07** du fichier de pistes. TCK-3382 a appris au champ à distinguer un catalogue illisible (`null`) d'un catalogue vide (`[]`). `/publish` lui passait `[]` pendant la lecture et après son échec : un geste sur le champ effaçait les choix, sans un mot.

## Delta à produire

- [x] `/publish` passe `null` tant que le catalogue n'est pas lu.
- [x] Le champ reçoit la requête du catalogue : l'échec se dit, la lecture en cours non, et « Réessayer » relance cette requête.
- [x] La lecture quitte la liste des échecs tus de `lectures-chemin-d-erreur.test.ts`.

## Critères d'acceptation

- [x] AC1 — catalogue en 500, brouillon `[1, 2]` et le nom proposé « Puits » : l'échec est dit ; retirer « Puits » garde `[1, 2]`.
- [x] AC2 — « Réessayer » relit le catalogue depuis le navigateur, sans relire la page, et les étiquettes reviennent.
- [x] AC3 — catalogue en cours de lecture : les choix restent, et aucun échec n'est affiché.

## Hors périmètre

- L'assistant connecté, dont le catalogue vient de la page serveur : il garde `EchecDuRendu`.

## Notes d'implémentation

- Ablations : `?? []` remis → les deux tests rouges (`tag_ids: []`) ; requête non transmise au champ → les deux rouges (« Réessayer » relit la page, et la lecture en cours se dit en échec).
