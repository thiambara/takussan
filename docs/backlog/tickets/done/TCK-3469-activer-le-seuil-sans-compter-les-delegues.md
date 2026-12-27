---
id: TCK-3469
title: "Activer le seuil d'approbation demande deux approbateurs, sans compter les délégués"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [back, paiements, reversements, quatre-yeux, delegations, pistes]
---

## Objectif utilisateur

L'agence qui active son seuil d'approbation garde deux personnes pour le tenir, même quand la délégation en cours prend fin.

## Contexte

Réf : **P293.04** du fichier de pistes, `validé`. Critères accordés : V2 et V7 (une activation acceptée jusqu'ici est refusée). ADR-0039 § 4 déjà amendé par la session.

## Décision du porteur

> activer le seuil exige deux approbateurs sans compter les délégués ; approuver et confirmer comptent les délégués comme aujourd'hui ; un seuil déjà actif ne change pas ; tests : un administrateur et un délégué → 422 `payout.threshold_needs_two_approvers`, deux administrateurs → 200, délégué en vigueur → approuve, 200 ; spec : ADR-0039 § 4, écrite ou amendée par la session

## Contrat de données

- `PATCH /api/agencies/{agency}` avec `payout_approval_threshold` sur une agence sans seuil : 422 `payout.threshold_needs_two_approvers`, code existant, dans un cas de plus.

## Delta à produire

- [x] `PayoutApprovers::permanentHolders()` : les approbateurs en propre.
- [x] `PayoutApprovalThreshold::change()` les compte pour activer, et eux seuls.
- [x] Test : `PayoutApprovalThresholdTest`.

## Critères d'acceptation

- [x] AC1 — Un administrateur et un délégué d'`agency_admin` : activation refusée, 422, seuil toujours nul.
- [x] AC2 — Deux administrateurs : 200.
- [x] AC3 — Le délégué en vigueur approuve un reversement : 200.
- [x] AC4 — Seuil déjà actif : le garder ou l'abaisser reste possible avec le délégué.

## Hors périmètre

- Le texte du refus dit « au moins deux membres actifs habilités à approuver » : il ne dit pas que le délégué ne compte pas.

## Notes d'implémentation

- Le contrôle est passé sous le verrou de l'agence : « activer » se juge sur la valeur en vigueur, relue là.
- Ablations, chacune remise : compter les délégués à l'activation → 1 rouge ; les exclure aussi quand on abaisse un seuil actif → 1 rouge.
