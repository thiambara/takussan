---
id: TCK-3985
title: "Le registre des droits compte les obligations par famille : une réservation n'est plus un paiement en attente"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, front, rgpd, console, pistes]
---

## Objectif utilisateur

L'opérateur lit au registre ce qui retient vraiment un effacement : bail, somme due, reversement ou réservation.

## Contexte

Réf : **P345.07** du fichier de pistes. `pending_payments` comptait tout ce qui n'est pas un bail : une réservation seule se lisait « 1 paiement en attente ».

## Décision du porteur

> le registre des droits rend un compte par famille (baux, sommes dues par la personne, sommes qui lui sont dues ou que son agence doit à un tiers, réservations) et n'affiche une ligne que pour une famille non vide ; aucun montant, nom ni référence ne s'ajoute ; ce qui retient un effacement ne change pas ; tests : une réservation seule → une ligne « réservation », aucun « paiement en attente » ; un reversement dû à un tiers → sa propre ligne ; aucune obligation → aucune ligne ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Aucun montant, nom ni référence ne s'ajoute.
- Ce qui retient un effacement ne change pas.

## Delta à produire

- [x] `AccountDeletionService::obligationCounts()` rend `open_leases`, `payments_due`, `payouts_due` et `open_bookings` ; `pending_payments` disparaît.
- [x] `PanneauDeDemande` : une ligne par famille non vide.
- [x] Textes `fr` et `en`, texte français en `wo` ; les clés « aucun bail » et « aucun paiement » partent.

## Critères d'acceptation

- [x] AC1 — Une réservation seule → une ligne « réservation », aucun paiement.
- [x] AC2 — Un reversement dû à la personne ou à un tiers → la ligne des reversements.
- [x] AC3 — Aucune obligation → aucune ligne d'obligation.

## Hors périmètre

- La ligne sur les pièces comptables gardées reste : elle ne dit pas une obligation.

## Notes d'implémentation

- Ce qui est dû à la personne et ce que son agence doit à un tiers partagent une famille, comme le dit la décision ; la phrase nomme les deux cas.
- Ablation front : sans le filtre des familles vides, 4 rouges.
