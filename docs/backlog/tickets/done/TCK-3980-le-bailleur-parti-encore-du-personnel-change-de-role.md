---
id: TCK-3980
title: "Un membre actif qui a cessé d'être bailleur peut changer de rôle"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3644, TCK-2753]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, equipe, bailleur, pistes]
---

## Objectif utilisateur

L'administrateur change le rôle d'un collègue actif, même si celui-ci n'est plus bailleur de l'agence.

## Contexte

Réf : **P342.07** du fichier de pistes. Le départ d'un bailleur laisse un profil `inactive` sans retour, que le changement de rôle lit comme une suspension : il demande de « réactiver » un membre que rien ne réactive. ADR-0108, amendement du 2026-12-26.

## Décision du porteur

> un profil de bailleur `inactive` ne compte plus comme membre non actif quand la personne tient dans l'agence un profil d'agent ou d'administrateur `active` et que le rôle demandé est `agent` ou `agency_admin` ; restent refusés : vers `owner`, un bailleur `blocked` ou `draft`, un profil du personnel non actif, et le bailleur parti qui n'a plus que ce profil ; son profil de bailleur reste `inactive` ; amendement d'ADR-0108 ; tests, par les deux routes : agent actif et bailleur parti → promu ; bailleur parti seul, bailleur `blocked`, agent suspendu et bailleur parti → 422 `user.role_member_not_active`

## Contrat de données

- `PUT /api/users/{u}/role` et `PUT /api/agencies/{a}/members/{u}/role`, existants, formes inchangées.

## Contraintes strictes (métier)

- Nul ne reçoit un profil actif du personnel sans en tenir déjà un (TCK-664).
- Le profil de bailleur parti ne se réactive pas.

## Delta à produire

- [x] `ChangementDeRole::exigerModifiable()`.
- [x] Tests par les deux routes.

## Critères d'acceptation

- [x] AC1 — Agent actif et bailleur parti → promu administrateur, puis rendu agent ; le profil de bailleur reste `inactive` ; vers `owner` → 422.
- [x] AC2 — Bailleur parti seul, bailleur `blocked` ou `draft` à côté d'un agent actif, agent suspendu et bailleur parti → 422 `user.role_member_not_active`.

## Hors périmètre

- Le retour d'un bailleur parti (ADR-0108 § 9).

## Notes d'implémentation

- L'amendement d'ADR-0108 était déjà écrit par le porteur.
- Ablation : sans la condition du profil actif du personnel, les cas « bailleur parti seul » et le refus vers `owner` rougissent par les deux routes.
