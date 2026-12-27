---
id: TCK-3800
title: "La colonne « Membres » des agences compte les personnes de l'onglet Équipe"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#98-agencyadminprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [back, console, pistes]
---

## Objectif utilisateur

Un opérateur lit dans la liste des agences le nombre de personnes qu'il trouvera dans l'onglet Équipe.

## Contexte

Réf : **P328.05** du fichier de pistes. Suite de TCK-1244 et TCK-1269 : l'administrateur est entré dans `User::scopeMembreDe()`, que lit l'onglet Équipe ; ce compte, écrit en SQL, n'avait pas suivi. Une agence neuve se lisait vide.

## Décision du porteur (déléguée)

validé (délégué) — `members_count` de `GET /api/admin/agencies` compte les personnes de `User::scopeMembreDe()` : agent, bailleur ou administrateur de l'agence, sans regard au statut du profil, une personne une seule fois, compte supprimé exclu ; un prestataire qui collabore avec l'agence n'est plus compté ; le tri `members_count` suit ce nombre ; ni le libellé « Membres », ni l'onglet Équipe, ni le `members_count` du tableau de bord de l'agence (personnel actif, TCK-595) ne changent ; tests : une agence avec un administrateur seul, un agent au profil inactif, un bailleur, une personne à deux profils et un prestataire → le compte de la liste égale `meta.total` de l'onglet Équipe, et le tri suit ; reste : `profileAgencies()` de `UserListResource` et `UserDetailResource`, qui oublie les agences d'un administrateur et qu'aucun écran trouvé ne lit

## Delta à produire

- [x] `AgencyModerationController::memberCountSubquery()` : administrateurs comptés, prestataires retirés, plus de condition sur le statut, compte supprimé exclu.
- [x] Test : le compte de la liste égale `meta.total` de l'onglet Équipe, et le tri suit.

## Critères d'acceptation

- [x] AC1 — Une agence qui n'a que son administrateur compte 1.
- [x] AC2 — Un agent au profil inactif compte, une personne à deux profils compte une fois, un prestataire ne compte pas.
- [x] AC3 — `sort=members_count` suit ce nombre, dans les deux sens.

## Hors périmètre

- Le libellé « Membres », l'onglet Équipe et le `members_count` du tableau de bord de l'agence.

## Reste à faire

`profileAgencies()` de `UserListResource` et `UserDetailResource`, qui oublie les agences d'un administrateur et qu'aucun écran trouvé ne lit

## Notes d'implémentation

- Le compte reste écrit par `agency_id` : la portée `membreDe`, corrélée à chaque ligne, relirait tous les comptes pour chaque agence. C'est le test qui tient les deux définitions ensemble.
- Ablations : condition `status = 'active'` remise sur les agents, 1 rouge ; compte supprimé non exclu, 1 rouge.
