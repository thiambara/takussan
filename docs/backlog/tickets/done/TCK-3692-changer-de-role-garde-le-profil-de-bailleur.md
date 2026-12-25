---
id: TCK-3692
title: "Donner un rôle d'agent ou d'administrateur à un bailleur garde son profil de bailleur"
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
    - "docs/models-spec.md#règle-6--1-profil--1-rôle-personnalisé"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
    - "docs/adr/0108-le-depart-d-un-bailleur.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, front, equipe, roles, bailleur, pistes]
---

## Objectif utilisateur

Le bailleur d'un bien loué rejoint l'équipe de l'agence sans perdre sa fiche, son plafond de travaux ni ses droits sur ses baux.

## Contexte

Réf : **P310.01** du fichier de pistes. Les deux routes de rôle envoyaient le profil de bailleur en corbeille, sans rien compter, alors que son départ (`DELETE /api/owners/{p}`) est refusé tant qu'il laisse un bien, un bail ou de l'argent dû.

## Décision du porteur

> `setAgent` et `setAgencyAdmin` ne suppriment plus le profil de bailleur, par les deux contrôleurs et sans condition d'inventaire : le départ du bailleur reste le seul geste qui y met fin ; il garde son statut, ses droits de bailleur et son plafond de travaux ; sans espace retenu, le profil du personnel passe avant celui de bailleur, côté API et côté front (`TYPE_DOMINANT`) ; tests : bailleur d'un bien loué passé agent, puis administrateur, par les deux contrôleurs → profil, plafond et fiche intacts ; `RattachementParInvitationTest` change avec la règle ; les profils déjà supprimés ne sont pas recréés ; spec : ADR-0031, amendée par la session

## Delta à produire

- [x] `ChangementDeRole` (qui a repris `setAgent` et `setAgencyAdmin`, TCK-3644) ne retire plus le profil de bailleur.
- [x] `HasProfiles::profiles()` rend agent, administrateur, bailleur, prestataire ; `TYPE_DOMINANT` du front suit.
- [x] Tests : `DeuxPortesDuRoleTest`, `ProfilesEndpointTest`, `RattachementParInvitationTest`, et au front `personas`, `profil-lie-de-la-coque`, `AppSidebar`.

## Critères d'acceptation

- [x] AC1 — Bailleur d'un bien loué passé agent, puis administrateur, par chaque route : profil, plafond de travaux et fiche intacts.
- [x] AC2 — Sans espace retenu, un membre du personnel aussi bailleur entre dans son espace du personnel, côté API et côté front.
- [x] AC3 — L'espace retenu l'emporte toujours sur cet ordre.

## Hors périmètre

- Les profils déjà supprimés par ces routes ne sont pas recréés (décision).
- Le passage du personnel à bailleur (P310.02, TCK-3694).

## Notes d'implémentation

- L'ordre vaut aussi pour l'hôte d'une agence individuelle, administrateur et bailleur : sans espace retenu, il entre comme administrateur. Son menu reste celui de l'hôte.
- Entre agent et administrateur, l'ordre d'avant ne change pas : l'agent d'abord.
- Ablations : la suppression remise pour l'administrateur, puis pour l'agent, deux rouges chacune ; l'ancien ordre, trois rouges à l'API et cinq au front.
