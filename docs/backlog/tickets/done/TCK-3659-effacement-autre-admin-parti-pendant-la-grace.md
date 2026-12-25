---
id: TCK-3659
title: "Une agence dont l'autre administrateur part pendant la grâce est fermée à l'exécution"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3657]
blocks: []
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

Une agence que plus personne n'administre ne reste pas ouverte au public : elle est fermée, et la plateforme peut la relever.

## Contexte

Réf : **P313.04** du fichier de pistes. Le point 4 de l'amendement du 2026-10-24 d'ADR-0048 veut que l'exécution passe l'agence `inactive` si l'autre administrateur est parti pendant les 30 jours de grâce. Le code ne faisait qu'écrire `outcome = succession` au journal, selon une hypothèse de TCK-2166 que ce ticket remplace.

## Delta à produire

- [x] `ErasedAgencyAdmin::settle()` : l'issue `succession` ferme l'agence, depuis `active` seulement, et reste journalisée.
- [x] Tests dans `EffacementAdminDAgenceTest`.

## Critères d'acceptation

- [x] AC1 — L'autre administrateur perd son profil pendant la grâce : agence `inactive` à l'exécution.
- [x] AC2 — Celui qui part retire lui-même l'autre (`DELETE /api/agencies/{agency}/members/{user}`) : de même.
- [x] AC3 — Les deux administrateurs demandent leur effacement : l'agence reste `active` après le premier, `inactive` après le second.
- [x] AC4 — L'effacement a lieu dans les trois cas, et le journal garde `outcome = succession`.
- [x] AC5 — Une agence suspendue le reste.

## Hors périmètre

- Ne plus compter comme « autre administrateur » un compte dont l'effacement est demandé.
- Refuser à celui qui part de retirer le dernier autre administrateur.

  Ces deux points sont des choix que l'ADR ne tranche pas ; ils restent au fichier de pistes.

## Notes d'implémentation

- Ablation : l'issue `succession` de nouveau sans effet → les trois cas de départ rouges ; garde de statut retirée → AC5 rouge.
