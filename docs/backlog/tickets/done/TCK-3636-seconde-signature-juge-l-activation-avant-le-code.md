---
id: TCK-3636
title: "La seconde signature d'un bail juge ce qui empêche l'activation avant d'essayer ou d'envoyer le code"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#82-leasesignature-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-308--codes-et-compteurs-consommés-avant-un-geste-qui-échoue"
tags: [back, bail, signature, otp, pistes]
---

## Objectif utilisateur

Le signataire d'un bail que quelque chose empêche d'entrer en vigueur l'apprend avant de recevoir un code, et un code déjà reçu sert encore une fois l'obstacle levé.

## Contexte

Réf : **P308.02** du fichier de pistes. Le code était retiré du cache avant l'activation, qui pouvait refuser : le ROLLBACK ne rend pas le cache. ADR-0042, amendement du 2026-12-25, point 1.

## Décision du porteur

> ce qui empêcherait l'activation (bien déjà loué, bail d'origine qui ne se renouvelle plus, échéance déjà réglée) est jugé sous le verrou avant d'essayer le code, puis rejugé à l'activation ; et avant d'envoyer le code quand l'autre partie a déjà signé, avec le même refus codé et sans SMS ; un seul endroit juge, lu par les deux ; tests : refus 409, l'obstacle levé, le même code signe ; obstacle présent à l'envoi → 409, aucun SMS, aucun délai de renvoi posé ; spec : ADR-0042, amendée par la session

## Contrat de données

Refus inchangés : 409 `lease.property_already_leased`, `lease.property_already_sold`, `lease.renewal_parent_not_renewable`, `lease.renewal_overlaps_paid_schedule`. `POST /api/leases/{id}/signature/otp` les rend aussi, quand l'autre partie a signé.

## Contraintes strictes (métier)

- Un seul endroit juge.
- L'ordre des verrous ne change pas : bien, bail, bail d'origine.

## Delta à produire

- [x] `LeaseService::jugerLActivation()` réunit les refus ; l'activation, la signature et l'envoi du code la lisent.
- [x] `LeaseRenewalService::parentARelever()` juge et verrouille le bail d'origine, `completeHandOver()` le relève.

## Critères d'acceptation

- [x] AC1 — Obstacle apparu après l'envoi : 409 ; obstacle levé, le même code signe et active, pour les trois refus.
- [x] AC2 — Obstacle présent à l'envoi : 409, aucun code, aucun délai de renvoi.
- [x] AC3 — La première signature reste ouverte sur un bien encore loué.

## Hors périmètre

- Un obstacle au moment de la première signature n'est pas annoncé : rien ne s'active encore, et il peut disparaître avant la seconde.

## Notes d'implémentation

- Ablations : service d'avant → 6 rouges sur 6 ; jugement retiré de `sign()` seul → 3 rouges.
- Le bien est jugé avant la relève, et non plus après : `BauxEnCours::refuserUnSecond` écarte déjà le bail d'origine par son identifiant.
