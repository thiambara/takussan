---
id: TCK-3488
title: "La maintenance qui couvre le dernier soir de la grâce la prolonge d'un jour"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#60-maintenancewindow-"
  adr:
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [back, baux, paiements, maintenance, pistes, adr-0147]
---

## Objectif utilisateur

Le locataire à qui la plateforme a refusé de payer le dernier soir a encore le lendemain, sans pénalité ni relance.

## Contexte

Réf : **P294.05** du fichier de pistes, `validé`. Critère accordé : V1 (quand une pénalité est due). ADR-0147, points 1 et 2. TCK-3486 fait déjà sauter les deux tâches pendant une fenêtre : ce ticket rend le jour.

## Décision du porteur

> les deux tâches sautent une fenêtre `read_only` ou `down`, et le délai de grâce gagne un jour quand la fenêtre a couvert son dernier soir ; tests, par mode : fenêtre au passage → ni pénalité ni relance, passage suivant dans la grâce prolongée → rien, au-delà → les deux ; sans fenêtre, inchangé ; spec : ADR-0147, écrite ou amendée par la session

## Delta à produire

- [x] `TempsDeMaintenance::graceProlongee()`.
- [x] `LateFeeCalculator` : `isApplicable()` juge sur la grâce prolongée ; `dansUnJourDeGraceRendu()` pour les relances.
- [x] `SendLeasePaymentReminders` : aucun jalon de retard dans un jour rendu ; il part ensuite.
- [x] Test : `GraceApresUneMaintenanceTest`.

## Critères d'acceptation

- [x] AC1 — En `read_only` et en `down` : fenêtre au passage, rien ; passage suivant dans la grâce prolongée, rien ; au-delà, pénalité et relance.
- [x] AC2 — Une fenêtre finie avant minuit le dernier soir compte ; deux soirs couverts rendent deux jours.
- [x] AC3 — Sans fenêtre, ou avec une fenêtre qui n'a pas touché ce soir-là, un simple bandeau ou une fenêtre annulée avant son début : inchangé.

## Hors périmètre

- La file « À traiter » des baux (`LeaseAttention`) calcule la grâce en SQL sans ce jour : elle peut dire le loyer en retard un jour plus tôt que la pénalité.

## Notes d'implémentation

- **Hypothèse** : le « dernier soir » va de 18 h à minuit, le dernier jour de la grâce, et le couvrir en partie suffit. Le constat part d'une fenêtre ouverte à 22 h 10.
- La règle suit la grâce du bail, pas la date due : sur un bail sans jour de grâce, le dernier soir est celui de la veille de l'échéance, puisque la pénalité tombe déjà à 02:00 le jour dû.
- Seul le jour rendu retient la relance. Pendant la grâce ordinaire, « 1 jour de retard » part comme avant.
- Ablation : pénalité jugée sur la grâce d'origine, 4 rouges ; relance non retenue, 4 ; un seul jour rendu au plus, 1 ; soir de 12 heures, 1 ; soir réduit à minuit, 2 ; fenêtre ouverte après minuit comptée, 1.
