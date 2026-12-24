---
id: TCK-3569
title: "Renommer un rôle ne rend plus à ses membres une capacité qu'un autre admin vient de retirer"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, roles, capacites, saisie, pistes]
---

## Objectif utilisateur

L'administrateur qui corrige le nom d'un rôle ne change rien aux capacités de ses membres.

## Contexte

Réf : **P303.02** du fichier de pistes. L'éditeur ne recopiait le rôle que si son identifiant changeait : le même rôle relu avec d'autres capacités gardait les anciennes cases, et un simple renommage les renvoyait. Règle écrite, dans le docblock de l'éditeur : il « n'envoie que ce qui a changé ».

## Delta à produire

- [x] Quand le même rôle est relu, le nom, la description et les capacités non touchés suivent ; ce qui est touché garde la saisie.

## Critères d'acceptation

- [x] AC1 — Rôle relu sans `team.invite`, sans saisie : la case se décoche, « Enregistrer » reste inactif.
- [x] AC2 — Nom changé avant ou après la relecture : aucun envoi de capacités, et la description envoyée est celle relue.
- [x] AC3 — Des capacités touchées gardent la saisie.

## Hors périmètre

- Fusionner case par case deux changements simultanés de capacités : l'API remplace toujours la liste entière.

## Notes d'implémentation

- Le nom et la description partent dans le même `PATCH` : la description non touchée devait donc suivre aussi, sinon un renommage la remettait à sa version d'avant.
- Sans le correctif : les 4 tests neufs rouges.
