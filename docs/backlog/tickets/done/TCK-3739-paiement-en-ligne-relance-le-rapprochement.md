---
id: TCK-3739
title: "Un paiement en ligne qui se solde relance les suggestions de rapprochement des relevés déjà importés"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#41-bankstatementline-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-315--la-date-dun-paiement-en-ligne"
tags: [backend, accounting, reconciliation, payments, pistes]
---

## Objectif utilisateur

L'administrateur retrouve, proposé en face de son crédit bancaire, un paiement en ligne confirmé après l'import du relevé.

## Contexte

Réf : **P315.04** du fichier de pistes. TCK-3463 ne relançait le rapprochement que pour un paiement saisi à la main. Avec la date du fournisseur (TCK-3735), le paiement tombe dans la fenêtre de sa ligne ; il restait à rejuger la ligne.

## Décision du porteur

> après P315.01 : les suggestions de rapprochement sont relancées quand un paiement en ligne se solde, sans rien confirmer d'office ; test : crédit importé, paiement confirmé dix jours plus tard → suggestion présente, non confirmée

## Delta à produire

- [x] `PaymentGatewayService` relance `RematchAfterManualSettlementJob` à la seule transition vers `paid` d'un loyer ou d'un acompte.
- [x] `LateFeeAloneCheckout` le relance pour la pénalité payée seule, à son montant figé et à sa date.
- [x] Tests : quatre cas dans `RematchAfterManualSettlementTest`.

## Critères d'acceptation

- [x] Crédit importé, loyer confirmé dix jours plus tard → suggestion présente, non confirmée.
- [x] De même pour un acompte et pour la pénalité payée seule.
- [x] Un paiement déjà soldé, vérifié de nouveau, ne relance rien.

## Hors périmètre

- Les factures : le rapprochement les cherche par leur date d'émission, que leur règlement ne change pas.
- Toute confirmation d'office.

## Notes d'implémentation

- `part` est une propriété hors du constructeur : une tâche déjà en file au déploiement se relit sans elle.
- La tâche garde son nom, que le catalogue des tâches et la file portent.
- Ablations, chacune rouge : loyer et acompte, pénalité seule, sa part, la seule transition. Cette dernière était d'abord verte (un webhook relivré est dédupliqué avant) : le cas passe par une vérification forcée.
