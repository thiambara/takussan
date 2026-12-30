---
id: TCK-3437
title: "Rôles d'agence : l'éditeur refuse de retirer la gestion des rôles au dernier administrateur qui la tient"
status: done
phase: P0
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-279]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#52-agencyrole--tck-279"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [back, roles, autorisation, pistes]
---

## Objectif utilisateur

L'administrateur d'une agence ne peut pas s'enfermer dehors : il reste toujours quelqu'un pour attribuer les rôles.

## Contexte

Réf : **P291.02** du fichier de pistes. TCK-279 (AC10) interdit au dernier administrateur de perdre `team.assign_role` par réaffectation (422 `last_administrator`). Décocher la même capacité sur le rôle qu'il porte passait en 200 ; l'agence n'avait alors plus personne pour lire, modifier ou attribuer un rôle.

## Contraintes strictes (métier)

- TCK-279, règle « last admin » : même refus, même message, même définition de l'administrateur qui reste, sur les deux voies.
- Le compte se prend sous verrou : deux administrateurs peuvent dégrader chacun leur rôle au même instant.

## Delta à produire

- [x] `AgencyRoleService::replaceCapabilities` refuse en 422 (`errors.capabilities`, message `last_administrator`) l'écriture qui retire `team.assign_role` à un rôle d'administrateur porté, quand aucun administrateur de l'agence ne la tient par un autre rôle.
- [x] La définition de l'administrateur qui reste est écrite une fois, pour les deux voies.
- [x] Tests dans `LastAdminGuardTest` et `DoubleEnvoiVerrouilleLaLigneMereTest`.

## Critères d'acceptation

- [x] AC1 — Seul administrateur au rôle personnalisé, `team.assign_role` retirée de ce rôle : 422 `last_administrator`, capacités inchangées, `GET …/roles` toujours 200.
- [x] AC2 — Un second administrateur au même rôle, ou celui d'une autre agence, ne débloque pas.
- [x] AC3 — Un administrateur qui la tient par un autre rôle débloque : 200.
- [x] AC4 — Restent modifiables : les autres capacités du rôle, un rôle qui n'avait pas la capacité, un rôle que personne ne porte.

## Hors périmètre

- Un administrateur **suspendu** compte comme celui qui reste, sur les deux voies : c'est la définition de TCK-279, relevée par le mesureur, inchangée ici.
- `assign()` compte toujours sans verrou : une réaffectation croisée avec une autre écriture garde la course d'avant.
- Prévenir dans l'éditeur avant l'envoi : l'écran affiche déjà le message du 422.

## Notes d'implémentation

- Verrou sur l'agence, pris avant celui du rôle : deux rôles différents ne partagent aucune ligne.
- Les restants se lisent en base, pas dans `AgencyRoleCapabilityCache` : le cache n'est purgé qu'après le commit de l'autre écriture.
- Ablations, une par une : garde retirée, 3 rouges ; porteurs du même rôle comptés comme restants, 2 ; verrou de l'agence retiré, 1 ; rôle non porté refusé, 1 ; état d'avant ignoré, 1.
- `GovernanceAlertTest::test_un_role_systeme_est_nomme_dans_la_langue_du_destinataire` vidait par le service le rôle système de tous les administrateurs, ce que la règle refuse désormais (la route le refusait déjà pour un rôle système) : sa scène garde `team.assign_role`, son objet, le nom du rôle dans l'avis, ne change pas.
