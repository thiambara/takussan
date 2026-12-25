---
id: TCK-3707
title: "L'éditeur de rôles ne crée ni ne clone plus de rôle de bailleur ou de prestataire"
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
tags: [frontend, roles, pistes]
---

## Objectif utilisateur

Un administrateur ne prépare plus un rôle qu'aucun écran ne lui permet ensuite de donner.

## Contexte

Réf : **P311.03** du fichier de pistes. « Créer » proposait le bailleur, « Cloner » s'offrait sur les rôles système de bailleur et de prestataire ; le seul sélecteur d'attribution est la fiche d'un membre de l'équipe.

## Décision du porteur

> l'éditeur ne propose plus ni « Créer » ni « Cloner » pour les types bailleur et prestataire ; les rôles existants restent lisibles, modifiables et supprimables, et l'API ne change pas ; le commentaire d'`ASSIGNABLE_BASE_TYPES` est corrigé dans le même ticket, la ligne de `docs/features.md` par la session après livraison ; tests : les deux types absents du choix, un rôle existant toujours modifiable ; spec : ADR-0016, amendée par la session

## Delta à produire

- [x] `CREATABLE_BASE_TYPES` (agent, administrateur) lue par `CreateRoleDialog` et par « Cloner » dans `AgencyRolesList`.
- [x] Commentaire d'`ASSIGNABLE_BASE_TYPES` corrigé : le rôle du prestataire est porté par la collaboration (ADR-0016).
- [x] L'avis d'un rôle système de ces deux types n'invite plus à le cloner (`admin.roles.editor.system_notice_not_clonable`, trois langues).

## Critères d'acceptation

- [x] Les deux types sont absents du choix de création ; « Cloner » est absent de leurs rôles.
- [x] Un rôle existant de ces types s'ouvre, se modifie et se supprime toujours.
- [x] L'API ne change pas.

## Hors périmètre

- La ligne de `docs/features.md` et l'amendement d'ADR-0016 : par la session, après livraison.

## Notes d'implémentation

- `ASSIGNABLE_BASE_TYPES` garde `owner` : l'API affecte un rôle de bailleur, et `AssignAgencyRoleInput` la décrit.
- Tests : 3 rouges avant correctif. Ablation, les quatre types rendus créables : 4 rouges.
- Le wolof de la clé neuve porte le texte français (pause du 2026-10-16).
