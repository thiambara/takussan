---
id: TCK-3198
title: "Un paiement ignoré libère sa ligne de banque et ne se rapproche plus"
status: done
phase: P2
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
tags: [api, rapprochement, pistes]
---

## Objectif utilisateur

L'administrateur qui sort un paiement du reste à rapprocher ne le retrouve pas rapproché par « Confirmer les N ».

## Contexte

Réf : **P258.08** du fichier de pistes, `validé` (V1). Le reste de TCK-3142. La ligne de banque proposée à un paiement
ignoré restait `suggested`, et `confirm-batch` l'acceptait.

## Décision du porteur

validé — le reste de TCK-3142 : ignorer un paiement libère la ligne de banque qui lui était proposée, et une confirmation, seule ou par lot, refuse un paiement ignoré ; test : la ligne redevient `unmatched`, `confirm-batch` ne la prend plus

## Contraintes strictes (métier)

- Le paiement ignoré n'est jamais écrit (TCK-2932).
- Ignorer porte sur l'échéance : sa pénalité payée seule, et la ligne proposée à celle-ci, ne changent pas.

## Delta à produire

- [x] `IgnoredPaymentService::ignore` : la ligne `suggested` du paiement redevient `unmatched`, champs vidés.
- [x] `confirmMatch` refuse un paiement ignoré : 422, `reconciliation.validation.payment_ignored` (fr, en, wo).
- [x] Un paiement ignoré n'est plus proposé à une ligne, ni rendu par la recherche manuelle.

## Critères d'acceptation

- [x] AC1 — Ignorer rend la ligne `unmatched` ; `confirm-batch` la refuse.
- [x] AC2 — Une proposition ancienne sur un paiement ignoré est refusée, seule et par lot.
- [x] AC3 — Le paiement remis au reste se propose et se confirme de nouveau.

## Hors périmètre

- Les lignes déjà `suggested` sur un paiement ignoré ne sont pas reprises en base : leur confirmation est refusée.

## Notes d'implémentation

- Le troisième point du delta n'est pas dans la décision, il en découle : sans lui, le relevé suivant reproposait le
  paiement ignoré, et cette seule ligne faisait refuser le lot entier, qui est tout ou rien.
- En `wo`, la clé neuve porte le texte français (wolof en pause).
- Avant correctif : 2 rouges sur 9. Ablation de l'exclusion des propositions : 1 rouge.
