---
id: TCK-3190
title: "Une caution rendue sort du total encaissé, la caution de séjour compte avec les cautions"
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
tags: [api, front, finances, cautions, pistes]
---

## Objectif utilisateur

L'administrateur lit dans « Payé » l'argent entré, et voit à part les cautions qu'il a rendues.

## Contexte

Réf : **P258.02** du fichier de pistes, `validé` (V1). Suite de TCK-2733 (la part des cautions) et de TCK-2892 (la caution
de séjour).

## Décision du porteur

validé — une caution rendue sort du total encaissé et s'affiche à part, sous sa propre clé ; la caution de séjour compte avec les cautions (`deposits_*`) ; garde : registre moins cautions égal à la tuile, avec ces deux types dans le décor

## Contraintes strictes (métier)

- La ligne d'une caution rendue reste au registre et dans son compte.
- L'acompte d'une réservation (`deposit`) est un revenu, pas une caution.

## Delta à produire

- [x] `meta.totals` : `amount`, `paid_amount` et `remaining_amount` sans la caution rendue ; `deposit_refunds_count` et
  `deposit_refunds_amount` ; `security_deposit` dans `deposits_*`.
- [x] Registre d'« Argent » : « hors cautions rendues … » sous le total, au bureau et au téléphone ; le total d'un jour les
  exclut aussi. `PaymentsHistoryTable` le dit sous « Payé ».

## Critères d'acceptation

- [x] AC1 — Loyers, deux cautions, une caution de séjour et une caution rendue : registre moins cautions = tuile.
- [x] AC2 — Une caution à rendre (`pending`) ne gonfle ni « En attente » ni le reste dû.
- [x] AC3 — Le registre dit le montant et le nombre des cautions rendues, et rien quand il n'y en a pas.

## Hors périmètre

- « Derniers encaissements » liste encore une caution rendue, sous son libellé « Remboursement de caution ».

## Notes d'implémentation

- Les totaux vivent dans `PaymentHistoryTotals`, et non plus dans le contrôleur.
- Avant correctif : 1 100 000 au registre au lieu de 800 000, et « En attente » à 300 000 pour une caution à rendre.
- En `wo`, les trois clés neuves portent le texte français (wolof en pause).
- Ablation du front (total du jour, mention) : 2 rouges.
