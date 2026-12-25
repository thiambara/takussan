---
id: TCK-3657
title: "L'effacement d'un administrateur ne lève plus la suspension de son agence"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: [TCK-3659, TCK-3661]
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
    - "docs/features.md#21-authentification--comptes"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, account, agency, pistes]
---

## Objectif utilisateur

La plateforme suspend une agence, et cette suspension tient jusqu'à ce qu'elle la lève elle-même, même si l'administrateur de l'agence efface son compte.

## Contexte

Réf : **P313.05** du fichier de pistes. `ErasedAgencyAdmin::settle()` posait `inactive` quel que soit le statut de l'agence, contre le point 1 de l'amendement du 2026-10-24 d'ADR-0048. Le verrou d'écriture ne vaut que pour `suspended` : il tombait donc avec l'effacement.

## Delta à produire

- [x] `ErasedAgencyAdmin::settle()` : `inactive` depuis `active` seulement, statut relu sous verrou dans la transaction.
- [x] Tests dans `EffacementAdminDAgenceTest`.

## Critères d'acceptation

- [x] AC1 — Espace `individual` suspendu avec un bailleur, hôte effacé : toujours `suspended`, et une écriture du bailleur rend 423 `agency.suspended`.
- [x] AC2 — Agence `standard` suspendue sans autre membre : toujours `suspended`.
- [x] AC3 — Une suspension posée pendant l'exécution, après la lecture des agences, tient.

## Hors périmètre

- Ce que devient une agence suspendue dont l'administrateur est effacé quand la plateforme la relève.

## Notes d'implémentation

- La relecture prend `for no key update`, le verrou que l'écriture prenait déjà, et non `for update` : celui-ci heurterait la clé étrangère de toute ligne de journal sur cette agence (`takussan-api/CLAUDE.md`, § Migrations, n° 10).
- Ablations : garde de statut retirée → 3 rouges ; relecture retirée → AC3 seul rouge.
