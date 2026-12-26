---
id: TCK-3981
title: "Une agence fermée et vide, sans bailleur actif, ne retient plus l'effacement de son locataire"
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
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, rgpd, account, lease, pistes]
---

## Objectif utilisateur

Le locataire d'une agence où plus personne ne peut encaisser ni clore obtient l'effacement de son compte.

## Contexte

Réf : **P345.03** du fichier de pistes. Le bail en cours et le loyer impayé retenaient ce locataire sans limite : ni lui, ni la console ne pouvaient les solder. L'amendement d'ADR-0048 du 2026-12-26 (point 3) est déjà écrit.

## Décision du porteur

> un bail, une échéance ou une facture ne retient plus le locataire quand l'agence est `inactive` sans personnel actif (`PresenceDansLAgence::fermeeSansPersonnel`) et que le bailleur du bail n'est plus actif ; les lignes comptables restent, détachées de l'identité comme à tout effacement ; même règle pour sa propre demande et pour la plateforme ; amendement d'ADR-0048 ; tests : la séquence du constat → 202, échéance toujours en base, montant et statut intacts ; témoins, agence active, agence fermée qui garde du personnel ou un bailleur actif → retenu

## Contraintes strictes (métier)

- Aucune ligne comptable n'est supprimée ni modifiée.
- Même règle pour la demande de la personne, pour la plateforme et pour le registre.
- Il suffit d'un membre du personnel actif, ou du bailleur du bail encore actif, pour que l'obligation reste.

## Delta à produire

- [x] `AccountDeletionService::collectOpenObligations()` : le bail, l'échéance et la facture d'un locataire tombent quand `PresenceDansLAgence::fermeeSansPersonnel()` et que le bailleur du bail ne peut plus agir (`MembresJoignables`).
- [x] Tests dans `ObligationsDEffacementTest`.

## Critères d'acceptation

- [x] AC1 — Agence fermée par l'effacement de son seul administrateur → demande du locataire 202 ; après exécution, échéance en base, montant et statut intacts, fiche détachée.
- [x] AC2 — Agence active, ou agence fermée qui garde un agent → les quatre obligations restent.
- [x] AC3 — Bailleur du bail encore actif → bail, loyer et facture du bail retenus ; parti, plus rien.

## Hors périmètre

- Le bail reste au statut en cours après l'effacement : personne ne le clôt.
- Les réservations ouvertes ne suivent pas cette règle : la décision nomme le bail, l'échéance et la facture.

## Notes d'implémentation

- Une facture sans bail n'a pas de bailleur à attendre : l'état de l'agence suffit.
- Un bailleur bloqué par la plateforme ne compte pas comme actif, selon la définition commune de `MembresJoignables`.
- Ablations : sans la condition sur l'agence, 2 rouges ; sans celle sur le bailleur, 1 rouge.
