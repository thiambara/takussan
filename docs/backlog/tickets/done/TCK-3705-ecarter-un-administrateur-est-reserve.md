---
id: TCK-3705
title: "Écarter un administrateur est réservé à un administrateur"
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
tags: [full, equipe, roles, permissions, pistes]
---

## Objectif utilisateur

Un administrateur ne perd pas son agence parce qu'un agent a reçu le droit de gérer l'équipe.

## Contexte

Réf : **P311.02** du fichier de pistes (V2). ADR-0031 § 2 réservait la suspension d'un administrateur ; le retrait et la rétrogradation ne regardaient que la capacité.

## Décision du porteur

> retirer, rétrograder ou suspendre un administrateur est réservé à un administrateur actif de l'agence, à l'administrateur principal ou à la console ; une seule règle, écrite une fois et lue par les trois gestes ; le bouton est caché à qui ne peut pas ; tests : agent tenant `team.remove` ou `team.assign_role` → refus sur un administrateur, inchangé sur un agent ; spec : ADR-0031 § 2, amendée par la session

## Delta à produire

- [x] `App\Services\Membership\AdministrateurReserve`, lue par la suspension, le retrait et le changement de rôle.
- [x] Code 403 `team.admin_departure_reserved` pour le retrait et la rétrogradation ; la suspension garde `team.admin_suspension_reserved`.
- [x] Écran Équipe : ni « Suspendre », ni « Retirer », ni type de profil modifiable sur un administrateur pour qui ne peut pas l'écarter.

## Critères d'acceptation

- [x] Un agent ou un bailleur qui tient les capacités reçoit 403 sur un administrateur ; rien n'est écrit.
- [x] Le même agent garde ses gestes sur un agent.
- [x] Un administrateur actif et l'administrateur principal, même sans profil d'administrateur, gardent les leurs.

## Hors périmètre

- L'amendement d'ADR-0031 § 2 : par la session.
- Affecter à un administrateur un rôle personnalisé plus faible (`PATCH /api/profiles/{p}/agency-role`) demande toujours la seule capacité `team.assign_role` : la décision ne nomme que trois gestes.

## Notes d'implémentation

- L'administrateur principal sans profil d'administrateur ne pouvait pas suspendre un autre administrateur : la règle commune le lui rend.
- La passation (`POST …/handover`) avec retrait passe par le même service, donc par la même règle.
- Le wolof des clés neuves porte le texte français (pause du 2026-10-16).
- Tests : `AdministrateurReserveTest`, 25 verts ; avant correctif, 7 rouges. Ablations : sans la règle dans le retrait, 3 rouges ; dans le changement de rôle, 2 ; sans l'exception de l'administrateur principal, 6 ; à l'écran, 1.
