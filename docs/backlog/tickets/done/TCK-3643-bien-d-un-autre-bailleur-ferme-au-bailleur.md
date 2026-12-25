---
id: TCK-3643
title: "Le bien d'un autre bailleur ne se supprime ni ne se dépublie, quel que soit le rôle du bailleur"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-311--rôle-personnalisé-de-bailleur-ou-de-prestataire-qui-porte-des-capacités-du-personnel"
tags: [api, roles, permissions, biens, pistes]
---

## Objectif utilisateur

Un bailleur garde la main sur son bien : aucun autre bailleur de l'agence ne le supprime ni ne le retire du site.

## Contexte

Réf : **P311.01** du fichier de pistes (A1). `PropertyPolicy::delete` et `::publish` demandaient la capacité et un profil quelconque dans l'agence, celui de bailleur compris. Avec un rôle personnalisé, un bailleur supprimait (204) un bien dont la fiche lui rendait 403. ADR-0031 § 2 : les ressources d'un autre bailleur lui sont étrangères ; `update` l'applique déjà.

## Delta à produire

- [x] `delete` et `publish` : le bien est à l'appelant (`BailleurDuBien`), ou l'appelant est personnel de l'agence du bien, en plus de la capacité.

## Critères d'acceptation

- [x] Un bailleur qui tient toutes les capacités `properties.*` est refusé sur le bien d'un autre : suppression, publication, dépublication, visibilité, et `not_found` dans le lot.
- [x] Sur son propre bien, ces gestes passent encore ; un agent qui tient les capacités agit sur tous les biens.

## Hors périmètre

`publishAt` (la création, où le bien n'existe pas encore) et la console ne changent pas.

## Notes d'implémentation

- Ablations : la condition retirée de `publish`, 1 rouge (dépublication) ; retirée de `delete`, 1 rouge (suppression 204).
