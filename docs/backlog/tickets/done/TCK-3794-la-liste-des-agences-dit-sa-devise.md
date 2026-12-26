---
id: TCK-3794
title: "La liste des agences de la console dit la devise de chaque revenu"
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
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#2-agency"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [back, front, console, devises, pistes]
---

## Objectif utilisateur

Un opérateur lit le revenu d'une agence en euros en euros, et voit aussi ce qu'elle encaisse dans une autre devise.

## Contexte

Réf : **P328.01** du fichier de pistes. Suite de TCK-3242 et TCK-3246 : la ligne servait `revenue_30d` et `other_currencies`, sans la `currency` que l'écran attend. Une agence en euros se lisait donc en francs, et ses autres devises étaient tues.

## Delta à produire

- [x] `GET /api/admin/agencies` : `currency`, celle de l'agence, sur chaque ligne (`AgencyModerationController::lignes()`).
- [x] Type `AdminAgency` : `currency` obligatoire.
- [x] Tests : `TableauxDeBordEnPlusieursDevisesTest`, et la cellule « Revenu » de la liste avec deux devises.

## Critères d'acceptation

- [x] AC1 — Une agence en francs et une agence en euros rendent chacune leur devise.
- [x] AC2 — Une agence en euros qui encaisse aussi des francs se lit « 2 000,00 € + 50 000 F ».

## Hors périmètre

- Les files de l'accueil de la console (P328.04).
- Aucun calcul ne change.

## Notes d'implémentation

- L'écran n'avait rien à changer : le test de la cellule était vert avant le correctif de l'API, il garde le lecteur `montantsLus`.
- Ablation : sans la clé dans `lignes()`, les deux tests de l'API rougissent (`Undefined array key "currency"`).
