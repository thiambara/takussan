---
id: TCK-3788
title: "Une vente ne compte plus dans les baux actifs ni dans les fins de bail à venir"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3786]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, tableau-de-bord, agenda, pistes]
---

## Objectif utilisateur

Les comptes de baux actifs, le motif « fin de bail proche » et l'agenda ne portent que des locations.

## Contexte

Réf : **P326.10** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). Sept lecteurs jugeaient le seul statut : une vente signée comptait pour toujours dans les baux actifs, et une fin restée sur sa ligne entrait dans « À traiter » et l'agenda.

## Décision du porteur

> après P326.09 : les comptes de baux actifs, le motif `ending_soon` et l'agenda ne prennent que les locations, par la même portée ; l'onglet « En cours » garde les ventes ; `active_leases_count` est recalculé une fois par migration ; la série de la plateforme change à compter du correctif, sans rattrapage ; tests : vente signée → chaque compte à zéro, onglet « En cours » à un ; migration → compteur juste ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `Lease::scopeLocations()` (hors ventes, tout statut), dont `scopeLocationsEnCours()` se sert.
- [x] Compteur `agencies.active_leases_count`, tableaux de l'agence et du bailleur, statistiques d'agence et `leases_active` de la plateforme lisent `locationsEnCours()` ; `ending_soon` et l'agenda lisent `locations()`.
- [x] Migration `2026_12_25_378800` : `active_leases_count` recompté une fois, sur les seules agences dont il est faux.

## Critères d'acceptation

- [x] Vente signée, même avec une fin → chaque compte, `ending_soon` et l'agenda à zéro ; onglet « En cours » à un.
- [x] Location → compte partout.
- [x] Migration → compteur juste, idempotente, baux supprimés exclus.

## Hors périmètre

- La tuile « Baux actifs » ouvre `/app/leases?status=active`, qui garde les ventes : le nombre de la tuile et celui de la liste peuvent différer. La décision garde les ventes à l'onglet « En cours » et ne dit rien de la tuile.
- La série `leases_active` n'est pas rattrapée (décision).

## Notes d'implémentation

- Au tableau du bailleur, la même requête somme `expected_monthly` : un loyer resté sur une vente n'y entre plus.
- `LeaseAttention` lit les baux sous l'alias `att` : `qualifyColumn` viserait la ligne extérieure, d'où le paramètre `$table` de la portée.
- Ablations, une par une : les cinq comptes, `ending_soon`, l'agenda, le type et la suppression dans la migration → 1 rouge chacune.
