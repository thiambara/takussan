---
id: TCK-3481
title: "La création d'un reversement refuse un net qui n'est plus celui que l'agent a lu"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [back, front, paiements, reversements, pistes]
---

## Objectif utilisateur

L'agent ne crée jamais un reversement d'un autre montant que celui qu'il a sous les yeux.

## Contexte

Réf : **P283.03** du fichier de pistes, `validé`. Critère accordé : V1 (un refus neuf à l'écriture d'un reversement). ADR-0039 est déjà amendé par la session (2026-12-24, point 3). La création recalculait au taux du jour, sans rien signaler.

## Décision du porteur

> le dialogue envoie le net lu ; s'il diffère du net recalculé sous verrou, 409 codé, aucun reversement créé, et le dialogue relit la préparation en disant que le montant a changé ; l'enregistrement du taux de l'agence invalide aussi la préparation en cache ; tests : taux changé entre les deux appels → 409, net identique → 201 ; spec : ADR-0039 § 4, écrite ou amendée par la session

## Contrat de données

- `POST /api/payouts` : `expected_net`, numérique et facultatif. Différent du net recalculé sous verrou, reprise déduite : 409 `payout.net_changed` (code neuf, trois langues), rien n'est écrit.

## Delta à produire

- [x] `StorePayoutRequest`, `PayoutService::createLocked()`.
- [x] `CreatePayoutDialog` envoie le net lu ; sur ce refus, il le dit et relit la préparation.
- [x] `FicheDeLAgence` : l'enregistrement périme les préparations en cache.
- [x] Tests : `PayoutPreparationTest`, `CreatePayoutDialog.test.tsx`, `FicheDeLAgence.facturation.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Taux changé entre la préparation et la création : 409, aucun reversement ; net relu : 201.
- [x] AC2 — Le dialogue garde le message, montre le nouveau net et envoie celui-ci à l'essai suivant.
- [x] AC3 — Enregistrer la fiche de l'agence périme le calcul déjà lu.

## Hors périmètre

- Rendre `expected_net` obligatoire : un appelant qui ne l'envoie pas garde le comportement d'avant.

## Notes d'implémentation

- Le net comparé est celui d'après reprise, le même que `totals.net` depuis TCK-3473 : une reprise née entre-temps refuse aussi.
- `wo` porte le texte français (wolof en pause).
- Ablations, chacune remise : comparaison retirée → 1 rouge ; relecture retirée du dialogue → 1 ; invalidation retirée de la fiche → 1.
