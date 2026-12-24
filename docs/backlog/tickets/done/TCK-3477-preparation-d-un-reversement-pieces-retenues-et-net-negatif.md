---
id: TCK-3477
title: "La préparation d'un reversement dit les pièces retenues et pourquoi un net négatif ne se reverse pas"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#28-payout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [back, front, paiements, reversements, baux, pistes]
---

## Objectif utilisateur

L'agent comprend, sur l'écran de préparation, ce que le calcul écarte et pourquoi il ne peut pas créer.

## Contexte

Réf : **P281.10** du fichier de pistes, `validé`. Critère accordé : V7 (textes et affichages neufs, plafond). La préparation proposait plus de factures que la création n'en acceptait, taisait les pièces encaissées par la plateforme, et grisait le bouton sans phrase.

## Décision du porteur

> (1) `service_provider_bill_ids` accepte 500 pièces, comme les trois autres listes ; au-delà, le 422 reste ; (2) la préparation rend aussi les pièces qui attendent le versement de la plateforme, et l'écran les liste sous le calcul avec `held_for_refund`, chacune avec sa raison (« En attente du versement de Takussan », « Remboursement à traiter »), hors des totaux ; (3) net négatif : « Les frais à déduire dépassent les encaissements de la période, commission déduite : le reversement ne peut pas être créé. » ; (4) `entry_cost` sort de `leases/defaults`, de son type et de ses jeux de test, celui de la fiche du bien inchangé ; tests : un par point

## Contrat de données

- `POST /api/payouts` : `service_provider_bill_ids`, 500 pièces au plus (100 avant), comme les trois autres listes.
- `GET /api/payouts/preparation` : clé neuve `awaiting_platform` (`kind`, `id`, `reference`, `amount`, `currency`, `paid_at`), hors des lignes et des totaux.
- `GET /api/leases/defaults` : `entry_cost` retiré.

## Delta à produire

- [x] `StorePayoutRequest`, `PayoutPreparationService::awaitingPlatform()`, `LeaseDefaults`.
- [x] `CreatePayoutDialog` : la section « Pas encore reversable, hors du calcul » (avec `held_for_refund`, déjà rendu) et la phrase du net négatif.
- [x] Quatre clés `payments.payoutDialog.*`.
- [x] Tests : `PayoutPreparationTest`, `ReversementApresLaPlateformeTest`, `LeaseDefaultsTest`, `CreatePayoutDialog.test.tsx`.

## Critères d'acceptation

- [x] AC1 — 101 factures proposées par la préparation sont acceptées par la création ; 501 rendent 422.
- [x] AC2 — Un loyer, un acompte et une pénalité en attente de la plateforme sont dits, hors totaux ; versés, ils passent dans les lignes.
- [x] AC3 — L'écran donne à chaque pièce retenue sa raison, et dit pourquoi un net négatif ne se crée pas.
- [x] AC4 — `leases/defaults` ne rend plus `entry_cost` ; la fiche du bien le garde.

## Hors périmètre



## Notes d'implémentation

- Hypothèse : le titre de la liste, que la décision ne donnait pas, est « Pas encore reversable, hors du calcul ».
- Les montants en attente sortent de `computeByCurrency()` : la règle du net des remboursements n'est pas récrite, et une pièce d'une autre devise garde la sienne.
- `wo` porte le texte français (wolof en pause).
- `LeaseDefaultsTest` : le test du total à l'entrée est remplacé par celui de l'absence de la clé.
- Ablations, chacune remise : plafond à 100 → 1 rouge ; `awaiting_platform` vide → 1 rouge ; liste retirée de l'écran → 1 ; phrase retirée → 1.
