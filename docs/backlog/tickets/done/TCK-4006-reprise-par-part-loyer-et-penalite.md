---
id: TCK-4006
title: "Un remboursement reprend au bailleur la pénalité et le loyer séparément, chacun sur ce qu'il en a reçu"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-346--ce-quun-amendement-dadr-chiffre-ou-nomme-et-que-le-code-livré-ne-tient-pas"
tags: [back, paiements, reversements, pistes]
---

## Objectif utilisateur

Le bailleur ne doit rendre que ce qu'il a reçu : rien pour une pénalité jamais reversée, le loyer et la pénalité quand les deux l'ont été.

## Contexte

Réf : **P346.01** du fichier de pistes, `validé`. Critère accordé : V1 (dette du bailleur). La somme des deux parts passait entière à `recordRefund()`, qui ne connaît que la ligne du loyer ; ADR-0039 (amendement du 2026-10-24, point 7) veut deux reprises.

## Décision du porteur

> à un remboursement, la part neuve de loyer et la part neuve de pénalité se calculent séparément et passent chacune à sa méthode (`recordRefund()`, `recordLateFeeRefund()`) : chaque reprise se juge sur ce que le bailleur a reçu de cette part, comme l'écrit ADR-0039 (amendement du 2026-10-24, point 7) ; les reprises déjà écrites ne sont pas réécrites ; tests : pénalité non reversée, 7 500 rendus → aucune reprise ; loyer et pénalité reversés, 157 500 rendus → 135 000 et 6 750 ; pénalité reversée, 7 500 rendus → 6 750 en part de pénalité ; loyer sans pénalité → inchangé

## Contrat de données

- Aucun changement d'API ni de schéma : `payout_clawbacks.part` porte déjà `payment` et `late_fee`.

## Delta à produire

- [x] `PaymentGatewayService::applyStatusToPayment()` : part neuve de loyer à `recordRefund()`, part neuve de pénalité à `recordLateFeeRefund()`.
- [x] Tests : `PayoutClawbackTest`, cinq cas.

## Critères d'acceptation

- [x] AC1 — Pénalité non reversée, 7 500 rendus : aucune reprise.
- [x] AC2 — Loyer et pénalité reversés, 157 500 rendus : 135 000 et 6 750.
- [x] AC3 — Pénalité reversée, 7 500 rendus : 6 750 en part de pénalité.
- [x] AC4 — Loyer sans pénalité : inchangé.

## Hors périmètre

- Les reprises déjà écrites ne sont pas réécrites.
- `docs/models-spec.md` § 107 dit encore que `payment` est la seule part écrite : à reprendre par `/sync-specs`.

## Notes d'implémentation

- Le constaté, le signal de la plateforme et l'avis portent toujours la somme des deux parts : seule la reprise se sépare.
- Sans le correctif : 4 rouges sur 12. Mutation (la part de pénalité n'est plus transmise) : 2 rouges.
