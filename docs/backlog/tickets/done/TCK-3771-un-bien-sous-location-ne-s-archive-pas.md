---
id: TCK-3771
title: "Un bien sous location ne s'archive pas"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, front, properties, leases, pistes]
---

## Objectif utilisateur

L'agence ne perd plus de vue un bien loué, ni son loyer en retard, en l'archivant.

## Contexte

Réf : **P327.02** du fichier de pistes. La suppression refusait déjà ce cas ; l'archivage passait sans un mot et sortait le bien des tuiles. Critère accordé : V7.

## Décision du porteur

> archiver un bien est refusé par `property.has_open_lease` tant qu'une location y est en cours, en préavis ou en signature, à l'unité, par le `PATCH` du bien et en lot (motif par bien), `abilities.archive` compris ; une vente ne retient pas le bien ; le retrait par le radar n'est pas concerné ; pour le cacher, l'agence garde « Dépublier » ; tests : location ouverte → refus par les trois chemins, tuiles inchangées ; vente `active` seule → archivé ; retrait par le radar inchangé ; textes en `fr` et `en`, texte français en `wo`

## Hypothèses (mode sans humain)

- Le lot de la console `/super-admin` passe par le même service (`PropertyBulkArchiveService`) : il refuse aussi, avec le même motif.
- Le message de `property.has_open_lease` sert la suppression et l'archivage : il dit les deux.
- Un brouillon de bail ne retient pas le bien : la décision nomme les baux en cours, en préavis ou en signature.

## Delta attendu

- [x] API : `GestesDuBien::sousLocation()` et `refuserDArchiver()`, lus par `PUT …/status`, `PATCH`, le lot et `abilities.archive`, sous le verrou du bien.
- [x] Front : le motif `has_open_lease` dans le bilan du lot et dans celui de la console.

## Critères d'acceptation

- [x] Location en cours, en préavis ou en signature → refus par les trois chemins, tuiles inchangées, `archive` faux.
- [x] Vente `active` seule → archivé.
- [x] Retrait par le radar inchangé.

## Hors périmètre

- Dire le refus dans le dialogue avant le geste : l'entrée « Archiver » disparaît du menu, comme « Supprimer ».

## Notes d'implémentation

- Une page de biens lit ses baux ouverts en une requête, partagée entre la suppression et l'archivage.
