---
id: TCK-4099
title: "Le rapport de la plateforme compte les factures payées en ligne"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: [TCK-4098]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#45-platformpayout-"
  adr:
    - "docs/adr/0057-instantanes-quotidiens-des-metriques-plateforme.md"
tags: [api, front, console, rapports, commission]
---

## Objectif utilisateur

L'équipe de la plateforme lit dans son rapport tout l'argent reçu en ligne et toute sa commission, factures comprises.

## Contexte

TCK-4098 verse à l'agence les factures payées en ligne à la plateforme et prend la commission. Le rapport de la console ne comptait encore que les loyers et les réservations : l'encaissé et les frais y étaient trop bas.

## Critères d'acceptation

- [x] Les factures que la clôture verse entrent dans l'encaissé et dans les frais, au taux et au plafond figés, pour ce qui reste après remboursement.
- [x] Une facture payée à l'agence ou en espèces, et un avoir, n'y entrent pas.
- [x] Chaque devise a son total ; la période se juge à la date de paiement.
- [x] L'accueil, le rapport de revenu et l'instantané quotidien disent le même chiffre.

## Hors périmètre

- Les tableaux de bord de l'agence et du bailleur, inchangés.
