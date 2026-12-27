---
id: TCK-3196
title: "Un paiement ne se rapproche que d'une ligne de banque : verrou du paiement, libération par sa ligne"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-258--finances-et-rapprochement"
tags: [api, rapprochement, concurrence, pistes]
---

## Objectif utilisateur

L'administrateur qui confirme ou délie une ligne de banque ne défait jamais le rapprochement d'une autre.

## Contexte

Réf : **P258.07** du fichier de pistes, `validé` (V1). `confirmMatch` verrouillait la ligne, pas le paiement : deux
confirmations sur deux lignes passaient toutes les deux, puis délier l'une libérait le paiement de l'autre.

## Décision du porteur

validé — la confirmation relit le paiement sous `lockForUpdate`, dans un ordre de verrous fixe, et refuse la seconde (`already_reconciled`) ; délier ou ignorer une ligne ne libère le paiement que s'il désigne cette ligne ; garde : ordre des requêtes, et `unmatch` sur l'état double

## Contraintes strictes (métier)

- Un seul ordre de verrous : paiements, puis lignes, chacun par identifiant croissant ; `IgnoredPaymentService` le suit déjà.
- Le lot reste tout ou rien.

## Delta à produire

- [x] `confirmMatch`, `confirmSuggestedBatch`, `unmatch`, `ignore` : le paiement verrouillé et relu avant la ligne.
- [x] `releasePayment` ne libère que le paiement qui désigne la ligne, pénalité seule comprise.

## Critères d'acceptation

- [x] AC1 — Chaque geste verrouille le paiement avant la ligne ; le lot, tous ses paiements avant ses lignes.
- [x] AC2 — La seconde confirmation d'un même paiement est refusée.
- [x] AC3 — Sur l'état double, délier ou ignorer la seconde ligne laisse le rapprochement de la première.

## Hors périmètre

- Les états doubles déjà en base ne sont ni cherchés ni réparés.

## Notes d'implémentation

- Un geste lit d'abord la ligne sans verrou, pour savoir quel paiement prendre ; si elle en désigne un autre une fois
  verrouillée, il est refusé (`already_reconciled` ; pour le lot, `batch_not_confirmable`).
- Une course à deux processus n'a pas été jouée : l'ordre des requêtes est la propriété testée, comme dans
  `DoubleEnvoiVerrouilleLaLigneMereTest`.
- Avant correctif : 4 rouges sur 5. Ablations séparées (verrou du paiement, condition de libération, verrous du lot) : 1
  rouge chacune.
