---
id: TCK-3461
title: "Annuler une facture libère la ligne de relevé qui lui était proposée"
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
    - "docs/models-spec.md#41-bankstatementline-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [back, compta, rapprochement, factures, pistes]
---

## Objectif utilisateur

L'administrateur qui rapproche un relevé ne se voit plus proposer de valider une facture qu'il a annulée.

## Contexte

Réf : **P281.06** du fichier de pistes, `validé`. Critères accordés : V7, et V1 par le précédent de P258.08. Même règle que P157.06 (TCK-1919, paiement rapproché ailleurs) et P258.08 (TCK-3198, paiement ignoré).

## Décision du porteur

> dans la transaction d'`InvoiceService::cancel()`, les lignes `suggested` sur la facture annulée repassent `unmatched`, paiement, part et confiance vidés, pour ses trois appelants ; les lignes confirmées ne changent pas, et la confirmation refuse toujours une facture annulée ; tests : plus aucune ligne `suggested` ne la vise, ligne confirmée sur une autre facture intacte

## Contrat de données

- Aucune route ni forme ne change. Écriture : `bank_statement_lines` (`match_status`, `matched_payment_*`, `matched_part`, `match_confidence`).

## Delta à produire

- [x] `BankStatementLine::libererLesPropositionsSur()` : la règle, écrite une fois pour les trois cas.
- [x] `InvoiceService::cancel()` l'appelle dans sa transaction.
- [x] Test dans `ReconciledInvoiceSettlementTest`.

## Critères d'acceptation

- [x] AC1 — Facture envoyée puis annulée : sa ligne proposée est `unmatched`, sans paiement, part ni confiance.
- [x] AC2 — Lignes proposées ou confirmées sur une autre facture, ou sur une échéance de même identifiant : inchangées.
- [x] AC3 — Confirmer la ligne sur la facture annulée : 422, comme avant.

## Hors périmètre

- Rejouer aussitôt le rapprochement de la ligne libérée.

## Notes d'implémentation

- Les trois appelants (route, départ anticipé, retenue de caution refusée) passent par `cancel()` ; seule la route est jouée par le test.
- L'ordre des verrous de `ReconciliationManager` (paiement, puis ligne) est gardé : la facture est verrouillée avant l'écriture des lignes.
- Ablation : appel retiré de `cancel()` → 1 rouge ; les gestes de TCK-1919 et TCK-3198 restent verts sur la règle partagée.
