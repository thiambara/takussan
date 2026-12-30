---
id: TCK-3645
title: "Une délégation de rôle ne se crée que par un auteur qui la rend effective"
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
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#66-roledelegation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-311--rôle-personnalisé-de-bailleur-ou-de-prestataire-qui-porte-des-capacités-du-personnel"
tags: [api, roles, permissions, delegations, pistes]
---

## Objectif utilisateur

Une délégation affichée « active » donne vraiment son rôle à la personne désignée.

## Contexte

Réf : **P311.06** du fichier de pistes (A1). Une délégation n'est en vigueur que si son auteur est agent ou admin actif de l'agence (ADR-0031, amendement du 2026-12-23, point 1). `RoleDelegationPolicy::create` ne demandait que la capacité : un bailleur qui la tient, ou un administrateur principal qui n'est que bailleur, créait une ligne `active`, annoncée au délégué, sans aucun effet.

## Delta à produire

- [x] `RoleDelegation::peutVenirDe()` : la condition de `scopeAuteurEnPoste`, sur la même liste de profils.
- [x] `RoleDelegationPolicy::create` et le droit d'agir du remplaçant (`updateAbsence`) l'exigent.
- [x] `team.delegate_role` sans effet pour un bailleur dans `CapabilityEffects`.

## Critères d'acceptation

- [x] Bailleur qui tient la capacité, et administrateur principal qui n'est que bailleur : 403, aucune ligne.
- [x] Toute délégation admise est en vigueur.
- [x] Une absence avec droit d'agir est refusée à cet auteur, à la déclaration comme à la modification ; le motif se modifie encore.
- [x] Lire la liste reste ouvert.

## Hors périmètre

L'écran des rôles montre encore « Déléguer » à qui tient la capacité ; aucun écran n'attribue un tel rôle à un bailleur (P311.03, à valider).

## Notes d'implémentation

- Dans `RoleDelegationTest`, l'administrateur principal n'avait qu'un profil de bailleur : ses délégations étaient donc inertes. Il a maintenant un profil d'administrateur.
- Ablations : condition retirée de `create`, 3 rouges ; `updateAbsence` remise sur `viewAny`, 1 rouge.
