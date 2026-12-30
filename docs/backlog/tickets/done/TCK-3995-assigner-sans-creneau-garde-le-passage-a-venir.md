---
id: TCK-3995
title: "Confier une intervention sans choisir de créneau garde le passage déjà annoncé"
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
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-347--valeurs-quun-geste-envoie-doffice-sans-lire-celle-de-lobjet"
tags: [front, maintenance, pistes]
---

## Objectif utilisateur

Le locataire n'attend pas un passage effacé sans qu'il le sache.

## Contexte

Réf : **P347.02** du fichier de pistes. Sans créneau choisi, la fiche et le tableau des files envoyaient `scheduled_at: null` : un passage à venir, déjà annoncé, disparaissait sans avis. Le porteur a décidé dans TCK-3749 qu'une réassignation directe garde la date.

## Delta à produire

- `corpsDAssignation` lit le passage fixé : à venir et sans créneau choisi, la clé `scheduled_at` ne part pas.
- Tests : `fiche.tck-2653.test.ts`, `fiche-d-intervention.tck-2653.test.tsx`.

## Critères d'acceptation

- [x] Passage à venir, aucun créneau choisi → corps réduit à `assigned_to`.
- [x] Passage dépassé ou absent, aucun créneau choisi → `scheduled_at: null`, comme avant.
- [x] Créneau choisi → il remplace le passage fixé.

## Hors périmètre

- L'API, qui garde déjà le créneau quand la clé est absente.

## Reste à faire

montrer le passage déjà fixé dans le choix du créneau, avec un choix « sans créneau » explicite, et avertir le demandeur quand un créneau est effacé

## Notes d'implémentation

- « À venir » se juge à l'instant, pas au jour comme la file « en retard » : un passage de ce matin, déjà passé, s'efface, sinon sa date passée serait annoncée au locataire.
- Le test de la fiche rougit sur le code d'avant : `scheduled_at: null` dans le corps.
