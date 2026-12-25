---
id: TCK-3644
title: "Les deux routes qui changent le rôle d'un membre appliquent une seule règle"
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
    - "docs/models-spec.md#règle-5--profil--rôle"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, equipe, roles, pistes]
---

## Objectif utilisateur

L'administrateur d'une agence reçoit la même réponse quelle que soit la route : l'administrateur principal garde son rôle, un membre suspendu ne redevient pas actif par une promotion, et une agence individuelle garde un seul administrateur.

## Contexte

Réf : **P310.03** et **P310.04** du fichier de pistes, même cause : la règle du changement de rôle était écrite dans deux contrôleurs, et chaque copie avait oublié des refus de l'autre.

- `PUT /api/agencies/{a}/members/{u}/role` acceptait de rétrograder l'administrateur principal et de promouvoir un agent suspendu (200), que `PUT /api/users/{u}/role` refuse depuis TCK-664.
- `PUT /api/users/{u}/role` donnait un second administrateur à une agence `individual` (200), que l'autre refuse depuis TCK-392.

## Contraintes strictes (métier)

- Mêmes refus et mêmes codes par les deux routes : 422 `user.role_change_self`, `user.role_primary_admin`, `user.role_member_not_active`, `user.role_last_admin` ; 403 `agency.individual_no_team`.
- L'autorisation et l'appartenance de la cible restent à chaque route : elles ne répondent pas la même chose.

## Delta à produire

- [x] Service `App\Services\Membership\ChangementDeRole`, appelé par les deux contrôleurs, qui n'écrivent plus de profil.
- [x] `tests/Feature/Team/DeuxPortesDuRoleTest.php` : les mêmes cas par chaque route.
- [x] Le cas de la route du compte dans `TeamFormationBoundaryTest`.

## Critères d'acceptation

- [x] AC1 — L'administrateur principal, un membre non actif, soi-même et le dernier administrateur reçoivent le même refus par les deux routes, et rien n'est écrit.
- [x] AC2 — Une agence `individual` refuse le geste par les deux routes.
- [x] AC3 — Un co-administrateur actif change toujours de rôle par les deux routes.

## Hors périmètre

- Le profil de bailleur supprimé par un changement de rôle (P310.01) et la sortie de l'équipe sans les gardes du retrait (P310.02) : au porteur. Le service reprend ces deux comportements tels quels.

## Notes d'implémentation

- Deux codes changent sur la route des membres, qu'aucun écran n'appelle : changer son propre rôle rend 422 `user.role_change_self` (c'était 403 `agency_role.own_assignment`), et le dernier administrateur 422 `user.role_last_admin` (c'était `agency_member.cannot_remove_last_admin`, qui reste au retrait). C'est le « un seul code par refus » de P310.10.
- Le compte du dernier administrateur se prend sous le verrou de l'agence, par les deux routes. La route des membres verrouillait la cible puis les profils restants, ce qui ne sérialise pas deux rétrogradations croisées.
- La route des membres garde son propre appel à `AgencyKindGuard`, avant l'appartenance de la cible : sans lui, une cible étrangère à une agence individuelle rendrait 422 au lieu de 403.
- Ablations, une par refus, toutes rouges : agence individuelle, administrateur principal, membre non actif, soi-même, dernier administrateur.
- L'ADR-0048 cite encore `UserRoleController::assertRoleChangeable`, devenu `ChangementDeRole::exigerModifiable`.
