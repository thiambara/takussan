---
id: TCK-3709
title: "Les rapports de l'agence et la création d'un reversement sont réservés à son personnel"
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
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#98-agencyadminprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-311--rôle-personnalisé-de-bailleur-ou-de-prestataire-qui-porte-des-capacités-du-personnel"
tags: [backend, permissions, reversements, pistes]
---

## Objectif utilisateur

Un bailleur ne lit pas les impayés ni les loyers des autres bailleurs de l'agence.

## Contexte

Réf : **P311.04** du fichier de pistes. `viewReports` et `PayoutPolicy::create` ne regardaient que la capacité et le profil actif : un bailleur au rôle personnalisé lisait la balance âgée et créait un reversement au nom d'un autre.

## Décision du porteur

> les rapports de l'agence, la préparation et la création d'un reversement exigent d'être du personnel de l'agence, en plus de la capacité ; `reports.view_agency` et `payouts.create` sont rangées sans effet pour un bailleur dans l'éditeur ; tests : bailleur tenant ces capacités → 403 des deux côtés ; personnel → inchangé ; spec : ADR-0031 § 2 et ADR-0049 § 4, amendée par la session

## Delta à produire

- [x] `AgencyPolicy::viewReports` exige `staffAgencyId()` égal à l'agence.
- [x] `PayoutPolicy::create`, lue aussi par la préparation, exige d'être du personnel de l'agence du profil actif.
- [x] `AgencyResource` ne rend `payout_approval_threshold` qu'au personnel.
- [x] `CapabilityEffects` : `reports.view_agency` et `payouts.create` sans effet pour un bailleur ; `payouts.create` et `payouts.approve` pour un prestataire, à qui il ne restait que ce seuil.

## Critères d'acceptation

- [x] Un bailleur qui tient ces capacités reçoit 403 sur les cinq rapports, la préparation et la création.
- [x] Le personnel garde ses accès ; la console aussi.

## Hors périmètre

- Les amendements d'ADR-0031 § 2 et d'ADR-0049 § 4 : par la session.

## Notes d'implémentation

- Avant correctif : 200 sur les rapports et sur la préparation.
- Ablations : sans l'exigence du personnel dans les deux policies, 6 rouges ; sur le seuil, 2 rouges.
- `staffAgencyId()` seule coûtait deux requêtes de plus à l'administrateur : `DashboardQueryBudgetTest` a rougi à 33 pour un plafond de 31. Le plafond n'a pas bougé : un profil actif d'agent ou d'admin, déjà chargé, suffit ; la requête ne sert qu'au bailleur. Ablation de ce raccourci (tout profil actif tenu pour du personnel) : 6 rouges.
