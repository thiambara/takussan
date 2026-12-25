---
id: TCK-3717
title: "L'éditeur ne laisse cocher à un bailleur que les capacités dont le geste peut réussir"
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
tags: [backend, permissions, roles, pistes]
---

## Objectif utilisateur

Une case cochable dans l'éditeur de rôles donne vraiment le droit que son nom annonce.

## Contexte

Réf : **P311.08** du fichier de pistes. Le relevé comptait pour un effet l'ouverture d'une liste ou un lot qui n'écrit rien : `team.suspend` et `properties.update_any` se cochaient pour un bailleur sans jamais lui donner leur geste.

## Décision du porteur

> après P311.03 et P311.04 : une capacité agit pour un type de rôle si le geste que son nom désigne, lecture ou écriture, peut y réussir ; ouvrir une autre page ou entrer dans un lot qui n'écrit rien ne compte pas ; `team.suspend` et `properties.update_any` deviennent sans effet pour un bailleur, `leases.rent_review_force`, `crm.assign` et `invoices.create` restent ; les cases déjà accordées sont gardées, aucun droit ne change ; tests : `CapabilityEffectsTest` suit la définition ; spec : ADR-0003, amendée par la session

## Delta à produire

- [x] La définition est écrite dans `CapabilityEffects` et dans `CapabilityEffectsTest` : le geste que le nom désigne, lecture ou écriture, peut réussir.
- [x] `properties.update_any` sans effet pour un bailleur ; `team.suspend` l'est déjà depuis TCK-3713.
- [x] Quatre sondes qui n'ouvraient que la liste de l'équipe ou du personnel, et celle du lot vide, sont retirées.

## Critères d'acceptation

- [x] `team.suspend` et `properties.update_any` ne se cochent plus pour un bailleur ; `leases.rent_review_force`, `crm.assign` et `invoices.create` restent.
- [x] Une case déjà accordée est gardée : l'éditeur la conserve (`CapabilityMatrix.test.tsx`, inchangé).
- [x] Aucun droit ne change : seul l'affichage du catalogue bouge.

## Hors périmètre

- L'amendement d'ADR-0003 : par la session.

## Notes d'implémentation

- Les sondes retirées n'ont fait changer que `properties.update_any` : 1 rouge avant la mise à jour du catalogue.
- Ablation, `properties.update_any` rendue effective : 2 rouges.
