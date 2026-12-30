---
id: TCK-3694
title: "Passer un membre du personnel « bailleur » passe par le retrait et ses gardes"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3692]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, equipe, roles, bailleur, pistes]
---

## Objectif utilisateur

L'administrateur qui change un agent en bailleur ne laisse derrière lui ni bien sans agent, ni tâche, ni délégation encore active.

## Contexte

Réf : **P310.02** du fichier de pistes. `AgencyMemberRemovalService` est LE chemin de sortie de l'équipe (portefeuille, délégations, marques d'agent principal, fils de bail, journal). Le changement de rôle vers `owner` supprimait les profils du personnel sans passer par lui.

## Décision du porteur

> passer un membre du personnel en bailleur passe d'abord par `AgencyMemberRemovalService`, avec toutes ses gardes et la passation du portefeuille, puis crée le profil de bailleur, dans la même transaction ; tests : dernier administrateur, administrateur principal et portefeuille non transmis → mêmes refus que le retrait ; sinon → bailleur créé

## Delta à produire

- [x] `ChangementDeRole::rendreBailleur` appelle le retrait, puis matérialise le profil de bailleur, dans la même transaction.
- [x] Tests dans `DeuxPortesDuRoleTest`, qui comparent chaque refus à celui de `DELETE /api/agencies/{a}/members/{u}`.

## Critères d'acceptation

- [x] AC1 — Dernier administrateur, administrateur principal et portefeuille non transmis : même code que le retrait, par les deux routes, et rien n'est écrit.
- [x] AC2 — Portefeuille vide : bailleur créé, délégation révoquée, ligne de journal `agent_removed`.
- [x] AC3 — Un membre qui n'est que bailleur : 200, rien ne change.

## Hors périmètre

- Assumer un portefeuille sans repreneur : c'est le choix `leave_unassigned` du retrait, que ces routes n'ont pas. La passation se fait d'abord.

## Notes d'implémentation

- Vers `owner`, deux codes changent : `agency_member.cannot_remove_primary_admin` et `agency_member.cannot_remove_last_admin` remplacent `user.role_primary_admin` et `user.role_last_admin`, qui restent pour la rétrogradation vers agent.
- Le verrou de l'agence ne se prend plus vers `owner` : le retrait verrouille les biens d'abord (ordre global des verrous), puis les autres profils d'administrateur.
- L'appel qui coupait le lien d'agenda part avec : le retrait le révoque lui-même.
- Ablations : suppression directe des profils au lieu du retrait, quatre rouges ; portefeuille assumé d'office, deux rouges.
