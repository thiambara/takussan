---
id: TCK-3192
title: "Un total d'argent par devise : un encaissement en euros ne s'additionne plus aux francs"
status: done
phase: P1
family: bug
estimate: M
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
tags: [api, front, finances, devises, pistes]
---

## Objectif utilisateur

L'administrateur d'une agence en francs qui a un bail en euros lit deux montants justes, jamais leur somme en francs.

## Contexte

Réf : **P258.03** du fichier de pistes, `validé` (V1). L'API accepte un bail dans toute devise de `Currency`.

## Décision du porteur

validé — aucune somme ne mêle deux devises : un total par devise, celle de l'agence d'abord, les autres à la suite, sans conversion ; vaut pour le registre, la tuile, les impayés, la balance âgée, les reversements et les factures de la synthèse ; garde : un loyer en EUR ne change pas le total en XOF

## Contraintes strictes (métier)

- Aucune conversion. Les comptes (paiements, baux, bailleurs) portent sur toutes les devises.
- Une agence à une seule devise garde la même réponse, clé pour clé, à `currency` près.

## Delta à produire

- [x] `other_currencies: [{currency, …montants}]` à côté des montants de `finance/summary`, `finance/aging` (cases, lignes,
  cautions détenues) et `meta.totals` de `payments/history` ; `currency` dans les deux dernières.
- [x] Balance âgée en PDF : les montants à la suite, plus « F CFA » d'office.
- [x] Écrans : tuiles du mois, « À faire », registre (bande de totaux, total d'un jour), impayés (résumé, tranches,
  sélection, dossier), balance âgée, « Mes paiements », carte des impayés de l'accueil.

## Critères d'acceptation

- [x] AC1 — Un loyer en EUR ne change pas l'encaissé en XOF, et se lit à côté.
- [x] AC2 — Impayés et tranches, reversements, factures en brouillon et cautions : un montant par devise.
- [x] AC3 — Balance âgée : une ligne par locataire ou bailleur, quelles que soient ses devises ; le PDF dit les deux montants.
- [x] AC4 — Registre : la devise de l'agence tient les montants ; un lecteur sans agence voit d'abord sa devise la plus fréquente.

## Hors périmètre

- Tableaux de bord de l'accueil, relevé du bailleur, calcul d'un reversement : angle 268, `à faire`.
- Le tri `-remaining_amount` compare toujours les nombres sans lire la devise.

## Notes d'implémentation

- Un compte de baux ou de bailleurs distincts ne se somme pas d'une devise à l'autre : `GROUPING SETS ((currency), ())`
  rend les deux lectures en une requête.
- Sous un montant en deux devises, la tuile « Encaissé » dit le nombre de paiements au lieu du pourcentage de variation,
  qui n'en décrirait qu'une.
- Un montant nul se tait quand une autre devise en porte un (« 1 000,00 € », pas « 0 F + 1 000,00 € »).
- Avant correctif : 301 050 au lieu de 300 000 pour l’encaissé, 7 tests d’API rouges sur 7. Ablation du front (les autres
  devises tues) : 4 rouges sur 4.
