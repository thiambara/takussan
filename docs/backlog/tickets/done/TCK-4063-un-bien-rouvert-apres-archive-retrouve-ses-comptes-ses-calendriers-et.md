---
id: TCK-4063
title: "Un bien rouvert après archive retrouve ses comptes, ses calendriers et un message juste"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-363--bien-rouvert-après-archive-ou-maintenance"
tags: [api, front, biens, migration, pistes]
---

## Objectif utilisateur

Un bien qui revient d'archive est compté, à jour, et l'écran dit s'il est en ligne.

## Contexte

Réf : **P363.01**, **P363.02**, **P363.03**, **P363.04** du fichier de pistes. « Publier » gardait la date d'archivage, le changement de statut ne disait pas que le bien restait hors ligne, et les calendriers importés attendaient jusqu'à une heure.

## Décision du porteur (déléguée)

> Le retour d'archive reste hors ligne tant que personne ne publie : on le dit, on ne le change pas.

## Contraintes strictes (métier)

- Sortir d'archive ne republie pas le bien : la règle est inchangée.
- L'écran ne recompose jamais « en ligne » : l'API le dit (ADR-0097).

## Delta à produire

- [x] `PropertyController::publish()` passe par `PropertyPublication::statusAttributes()`.
- [x] `PUT …/status` rend `is_online` ; message « Le bien reste hors ligne ».
- [x] `PropertyObserver` relit les calendriers au retour d'archive ou de vente.
- [x] Migration `2026_12_27_363010` : `archived_at` effacé des biens non archivés.
- [x] Deux phrases de « Hors ligne » corrigées.

## Critères d'acceptation

- [x] AC1 — Archivé puis publié → `archived_at` vide, en ligne.
- [x] AC2 — Archivé puis « Disponible » → `is_online` faux, et l'écran le dit.
- [x] AC3 — Retour d'archive → une tâche par calendrier ; passage en indisponible → aucune.

## Hors périmètre

- Republier d'office un bien sorti d'archive.
