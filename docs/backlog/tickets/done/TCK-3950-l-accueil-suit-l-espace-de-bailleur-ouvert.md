---
id: TCK-3950
title: "Dans son espace de bailleur, un agent ou un administrateur a l'accueil du bailleur"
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
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, accueil, profil-actif, bailleur, pistes]
---

## Objectif utilisateur

Une personne qui est du personnel et bailleur dans la même agence trouve, dans son espace de bailleur, l'accueil du bailleur.

## Contexte

Réf : **P342.05** du fichier de pistes. L'attendu est écrit dans ADR-0096 : « `/app` rend la journée de la persona du profil actif ». `GET /api/dashboard/me` choisissait la vue d'après tous les profils de l'agence.

## Contraintes strictes

- Sans profil de bailleur actif, l'ordre d'aujourd'hui ne change pas (console, administrateur, agent, bailleur, client).
- La vue du bailleur ne porte que sur ses propres biens.

## Delta à produire

- `DashboardRoleResolver` : profil actif de bailleur → vue `owner`.

## Critères d'acceptation

- [x] Bailleur seul, agent et bailleur, administrateur et bailleur : sous le profil de bailleur, vue `owner`, un seul bien compté sur deux.
- [x] Les deux doubles, sous leur profil du personnel : vue `agent` ou `agency_admin`.

## Notes d'implémentation

- Ablation : sans la règle, les deux cas « espace de bailleur » des doubles rougissent (`agent`, `agency_admin` au lieu de `owner`).
- Aucun changement au front : la page lit `data.role` et rend déjà l'accueil du bailleur.
