---
id: TCK-3507
title: "On n'accorde par un rôle que ce qu'on tient soi-même, et jamais à soi"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [back, front, autorisation, roles, gouvernance, pistes, adr-0031]
---

## Objectif utilisateur

L'agence confie la gestion des rôles à un membre sans lui confier, par ricochet, tout le reste.

## Contexte

Réf : **P291.05** du fichier de pistes, `validé`. Critère accordé : V2. ADR-0031, amendement du 2026-12-24, point 4, déjà écrit par la session.

## Décision du porteur

> on n'accorde que les capacités que l'on tient soi-même (capacités d'un rôle, copie d'un rôle, affectation d'un rôle à un membre), et l'on ne touche ni à son propre rôle ni à sa propre affectation, administrateur principal excepté ; retirer une capacité que l'on ne tient pas à un autre rôle reste possible ; `role_assigned` entre dans les alertes de gouvernance ; les rôles déjà accordés ne changent pas ; tests : les deux requêtes du constat → 403, capacité tenue → 200, administrateur principal → 200, alerte à l'attribution ; spec : ADR-0031, écrite ou amendée par la session

## Contrat de données

- 403 `agency_role.capability_not_held` (`params.capabilities` : les capacités en cause), 403 `agency_role.own_role`, 403 `agency_role.own_assignment`.
- `AgencyRole` gagne `own_role_locked` : le lecteur porte ce rôle et n'est pas l'administrateur principal.
- Avis `governance.role_assigned` : `role`, `member`, `actor`.

## Delta à produire

- [x] `OctroiDeRole` : la règle, écrite une fois, pour les capacités d'un rôle, sa copie, l'affectation d'un rôle personnalisé et celle d'un rôle système (`PUT /users/{u}/role`, `PUT /agencies/{a}/members/{u}/role`).
- [x] `role_assigned` dans `GovernanceAlertService`, textes fr, en, et le français pour le wolof.
- [x] Front : l'éditeur met en lecture seule le rôle du lecteur et dit pourquoi ; sa propre fiche n'offre plus le choix du rôle.

## Critères d'acceptation

- [x] AC1 — Les deux requêtes du constat rendent 403, et rien n'est écrit.
- [x] AC2 — Une capacité tenue s'accorde (200) ; une capacité non tenue déjà là se garde ou se retire.
- [x] AC3 — L'administrateur principal change son rôle, son affectation, et accorde ce qu'il ne tient pas.
- [x] AC4 — Affecter un rôle avertit les autres administrateurs, une seule fois.

## Hors périmètre

- Inviter un administrateur reste jugé par `team.assign_role` seul (`AgencyPolicy::changeMemberRole`) : la décision nomme les membres, pas les invités.
- Désactiver dans la matrice les cases que l'auteur ne tient pas : le refus se lit à l'enregistrement.

## Notes d'implémentation

- Ablations, une par une : capacités non comparées → 5 rouges ; son propre rôle → 1 ; sa propre affectation → 2 ; exception du principal → 2 ; capacité tenue par délégation → 1 ; `role_assigned` hors des alertes → 1 ; front, éditeur → 1, fiche du membre → 1, texte de l’avis → 1.
- Une capacité tenue par délégation ne s’accorde pas : elle finirait après la délégation (`allowsDirectly`).
- La règle change un geste de TCK-1498 : un agent qui porte `team.assign_role` ne nomme plus un administrateur, puisqu’il ne tient pas ses capacités. `MemberRoleChangeCapabilityTest` le dit.
- Renommer son propre rôle est refusé aussi : « ne pas toucher à son propre rôle ».
- `LastAdminGuardTest` : l’administrateur du décor devient le principal, sans quoi le refus de sa propre affectation masque celui du dernier administrateur.
