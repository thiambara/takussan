---
id: TCK-3385
title: "La sourdine d'un fil ne s'offre qu'une fois son état lu"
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
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, messagerie, resilience, pistes]
---

## Objectif utilisateur

La personne qui a coupé les notifications d'un fil ne se voit pas proposer de les couper une seconde fois.

## Contexte

Réf : **P285.05**. Une conversation non lue comptait comme un fil qui notifie : la feuille offrait « Couper les
notifications » et envoyait `{ is_muted: true }`, sans moyen de les rétablir.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Le libellé dit l'état du fil, et le geste l'inverse (TCK-2632) : sans état lu, pas de bascule.

## Delta à produire

- [x] Feuille du fil (téléphone) : pas de bascule tant que la conversation n'est pas lue.
- [x] En-tête du fil : de même au menu et au bouton des groupes ; un « ⋯ » sans aucune entrée ne s'affiche pas.

## Critères d'acceptation

- [x] AC1 — Conversation non lue : aucune bascule dans la feuille ; les autres lignes restent.
- [x] AC2 — `ChatView`, conversation non lue : aucune bascule dans l'en-tête.
- [x] AC3 — Conversation lue : les bascules d'avant.

## Hors périmètre

- Dire l'échec de la lecture dans la feuille : la piste ne demande que de retirer la bascule.

## Notes d'implémentation

- Sans le correctif, chacun des trois tests neufs rougit (feuille, en-tête, `ChatView`).
