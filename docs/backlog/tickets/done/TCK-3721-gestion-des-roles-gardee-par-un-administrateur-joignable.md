---
id: TCK-3721
title: "Un administrateur suspendu ou bloqué ne garde plus la gestion des rôles à la place du dernier"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3719]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, agency, roles, pistes]
---

## Objectif utilisateur

Le dernier administrateur qui peut encore attribuer les rôles ne perd pas cette capacité par mégarde.

## Contexte

Réf : **P313.07** du fichier de pistes. `AgencyRoleService::adminsInControl()` lisait le rôle des autres administrateurs, ni le statut de leur profil ni celui de leur compte. Remplace le compte de TCK-3437, qui laissait ce cas hors de son périmètre.

## Décision du porteur

> `adminsInControl()` lit la définition de P313.01 : un administrateur suspendu ou bloqué ne compte plus comme celui qui garde la gestion des rôles ; ceci remplace le compte de TCK-3437 ; tests : l'autre administrateur suspendu → la capacité du dernier ne se retire pas ; spec : ADR-0031 § 3, amendée par la session

## Delta à produire

- [x] `adminsInControl()` part de `MembresJoignables` (TCK-3719).
- [x] Tests dans `LastAdminGuardTest`.

## Critères d'acceptation

- [x] AC1 — L'autre administrateur est suspendu dans l'agence : retirer `team.assign_role` du rôle du dernier rend 422 `last_administrator`, et rien n'est écrit.
- [x] AC2 — Même refus quand il se réaffecte à un rôle sans cette capacité.
- [x] AC3 — Mêmes refus quand l'autre est bloqué par la plateforme.

## Hors périmètre

- Le retrait, la suspension et la rétrogradation (P313.08, TCK-3727).

## Notes d'implémentation

- Rouge avant correctif dans les deux états, sur la première voie jouée ; la seconde lit la même méthode. Le rouge d'avant correctif vaut ablation : le correctif tient en une expression.
