---
id: TCK-3300
title: "Le registre des routes plateforme ne prête plus au super-admin un pouvoir qu'il n'a plus"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, documentation, autorisation, pistes]
---

## Objectif utilisateur

Que la personne qui range une route neuve lise ce que le code fait, et ne croie pas à 213 trous ni à une autorisation
déjà jugée.

## Contexte

Réf : **P276.09** du fichier de pistes. 213 actions portaient le motif « `Gate::before` l'ouvre au super-admin sans
second facteur ». Depuis [ADR-0144](../../../adr/0144-le-super-admin-n-a-la-vue-plateforme-que-dans-la-console.md),
`Gate::before` ne vaut que sous `/api/admin/*`.

## Delta à produire

- [x] Le motif `NON_GARDE` et le docblock de `PlatformAnyRouteExempt`.
- [x] Le docblock de `ProtectedActionsCoverageTest`, qui portait la même phrase.

## Critères d'acceptation

- [x] AC1 — Le motif dit que hors console `Gate::before` n'ouvre rien, et qu'il ne prouve pas l'autorisation de la route.
- [x] AC2 — Ni les listes ni la garde ne changent : le registre reste la décision (b) du porteur.

## Reste à faire

- La note datée à l'ADR-0033 § 8, qui porte la même phrase : `docs/adr/` est réservé au porteur.

## Notes d'implémentation

- Aucune ablation possible : seul un texte change, et la garde ne juge qu'un motif non vide. Le fait énoncé est tenu
  par `VuePlateformeDansLaConsoleSeuleTest`.
- Les trois actions de `TagController`, elles, sont sous `/api/admin/*` : `RequireTwoFactor` y exige déjà le second facteur.
