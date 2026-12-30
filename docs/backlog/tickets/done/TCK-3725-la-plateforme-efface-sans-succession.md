---
id: TCK-3725
title: "La plateforme efface le seul administrateur d'une agence sans qu'il ait à nommer un successeur"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3723]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, account, console, agency, pistes]
---

## Objectif utilisateur

La plateforme peut effacer le compte bloqué d'un fraudeur, même s'il est le seul administrateur d'une agence qui a du personnel.

## Contexte

Réf : **P313.02** du fichier de pistes. La console opposait `agency_admin_succession` au compte à effacer. Bloqué, il ne peut nommer personne, et aucune route de la console ne le fait à sa place. La règle est écrite à l'ADR-0048, amendement du 2026-12-25, point 1.

## Décision du porteur

> l'obligation `agency_admin_succession` n'est pas opposée à un effacement demandé par la plateforme ; l'agence passe alors `inactive` à l'exécution (point 4 de l'amendement du 2026-10-24) ; la personne qui efface son propre compte garde l'obligation ; tests : seul administrateur bloqué, agence avec du personnel → effacement par la console accepté, agence `inactive` à l'exécution ; spec : ADR-0048, amendée par la session

## Delta à produire

- [x] `AccountDeletionService::collectOpenObligations()` : `parLaPlateforme` écarte la succession, et elle seule.
- [x] `UserLifecycleController::erase` et `requestDeletion` avec un opérateur l'emploient ; le registre des demandes de droits (`obligationCounts`) aussi.
- [x] Test dans `AdminUserLifecycleTest`.

## Critères d'acceptation

- [x] AC1 — Seul administrateur bloqué, agence avec un agent : l'effacement par la console rend 202, et l'agence reste `active` pendant le délai de grâce.
- [x] AC2 — À l'exécution, le compte est effacé et l'agence passe `inactive`.
- [x] AC3 — La personne qui efface son propre compte garde l'obligation.

## Hors périmètre

- Les autres obligations (baux, loyers, factures, réservations, reversements) retiennent toujours la console.
- Rouvrir l'agence et lui nommer un administrateur (P318.06).

## Notes d'implémentation

- `obligationCounts` compte tout ce qui n'est pas un bail comme « paiements » : sans l'ajustement, le registre annonçait un paiement en attente pour chaque effacement que cette règle vient d'ouvrir.
- L'agence ferme par l'issue `succession` de `ErasedAgencyAdmin::settle()` (TCK-3659), inchangée.
- Ablations : l'obligation opposée de nouveau par `requestDeletion`, ou comptée de nouveau par le registre : 1 rouge chacune.
