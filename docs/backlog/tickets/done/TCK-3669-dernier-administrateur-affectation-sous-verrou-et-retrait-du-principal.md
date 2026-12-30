---
id: TCK-3669
title: "Dernier administrateur : l'affectation d'un rôle compte sous verrou, et « Retirer » n'est plus offert sur l'administrateur principal"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-279, TCK-3437]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#52-agencyrole--tck-279"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, front, roles, equipe, pistes]
---

## Objectif utilisateur

Deux administrateurs qui changent leurs rôles au même instant ne laissent pas l'agence sans personne pour les attribuer. L'écran Équipe ne propose pas un retrait que l'API refuse toujours.

## Contexte

Réf : **P313.09** du fichier de pistes. TCK-3437 compte les administrateurs restants sous verrou quand on édite un rôle, et laissait l'affectation (`assign()`) hors de son périmètre : deux affectations croisées passaient toutes les deux. « Retirer » s'offrait sur l'administrateur principal, dans la liste et sur sa fiche, alors que l'API répond 422 `agency_member.cannot_remove_primary_admin` (ADR-0048).

## Contraintes strictes (métier)

- Même règle « last admin », même refus et même message qu'avant : seul le moment du compte change.
- Le verrou se prend sur l'agence, comme dans `replaceCapabilities()` et `ChangementDeRole`.

## Delta à produire

- [x] `AgencyRoleService::assign` : pour un profil d'administrateur, l'agence est verrouillée avant le compte ; compte, écriture et journal courent dans la même transaction.
- [x] Ce que le rôle visé accorde se lit en base sous ce verrou, pas dans le cache.
- [x] Écran Équipe : « Retirer » absent de la liste et de la fiche pour l'administrateur principal.

## Critères d'acceptation

- [x] AC1 — L'affectation d'un administrateur prend le verrou de l'agence avant de lire les capacités du rôle visé et de compter les restants.
- [x] AC2 — Le dernier administrateur affecté à un rôle qui vient de perdre `team.assign_role`, cache encore ancien : 422.
- [x] AC3 — Menu de la liste et fiche (bureau et téléphone) de l'administrateur principal : pas de « Retirer ». Un autre membre l'a toujours.

## Hors périmètre

- Qui compte comme administrateur restant, suspendu ou bloqué compris (P313.07), et les sorties qui ôtent le dernier porteur de la capacité (P313.08).
- L'ordre des verrous du retrait d'un membre, qui ne prend pas l'agence d'abord : antérieur, et commun à `ChangementDeRole`.

## Notes d'implémentation

- La lecture en base du rôle visé ferme la même course avec `replaceCapabilities()`, qui ne purge le cache qu'après son commit.
- L'ordre des requêtes est ce que le test observe ; la course à deux connexions réelles n'est pas jouée (`RefreshDatabase`).
- Ablations, une par une : verrou retiré, 1 rouge ; cache relu, 1 ; fiche, 2 ; liste, 2 (dont TCK-1412).
