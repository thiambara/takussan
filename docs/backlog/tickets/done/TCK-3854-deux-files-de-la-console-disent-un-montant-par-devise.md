---
id: TCK-3854
title: "Les files « Paiements en échec » et « Reversements » de la console disent un montant par devise"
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
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#45-platformpayout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [back, front, console, devises, pistes]
---

## Objectif utilisateur

Un opérateur lit à l'accueil de la console ce qui a échoué et ce qui est à approuver, dans chaque monnaie.

## Contexte

Réf : **P328.04** du fichier de pistes. Les deux files additionnaient toutes les devises, et l'écran écrivait la somme en francs : 1 000 € et 50 000 F donnaient « 51 000 F ».

## Décision du porteur

> les files « Paiements en échec » et « Reversements à approuver » de l'accueil de la console rendent une somme par devise, sans conversion : les francs dans `amount`, les autres dans `other_currencies` ; l'écran les dit à la suite, les francs d'abord ; `count`, l'âge et l'ordre des files ne changent pas ; tests : un par file avec 1 000 € et 50 000 F → deux montants, jamais 51 000 ; une seule devise → l'affichage d'aujourd'hui ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `PaymentSupervisionService::failedQueue()` et `PayoutsToApproveQueue` : montants groupés par devise.
- [x] `QueueMeasure` et `GET /api/admin/console/home` : `amount` en francs, `other_currencies` absent sans autre devise.
- [x] « À traiter » : les francs, puis chaque autre devise.
- [x] Tests : un par file avec deux devises, la réponse HTTP, l'écran.

## Critères d'acceptation

- [x] AC1 — 1 000 € et 50 000 F en échec : `count` 2, `amount` « 50000.00 », EUR « 1000.00 » à part ; l'écran dit « 50 000 F + 1 000,00 € ».
- [x] AC2 — De même pour les reversements à approuver.
- [x] AC3 — En francs seuls, la réponse et l'écran ne changent pas.

## Hors périmètre

- Le compte, l'âge et l'ordre des files.

## Notes d'implémentation

- `failedQueue()` passe par `metric()`, le groupement que la page Paiements employait déjà.
- Aucun libellé ajouté : les clés existantes reçoivent la suite des montants.
- Une file sans aucun franc se lit « 0 F + 1 000,00 € », comme « Ce mois » sur la même page.
- Ablation : les devises de nouveau additionnées dans `QueueMeasure::amounts()`, les trois tests de l'API rougissent sur « 51000.00 » ; l'écran rougissait avant son correctif.
