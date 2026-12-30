---
id: TCK-3896
title: "L'heure d'une visite proposée depuis un fil est celle de Dakar"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, messaging, visits, pistes]
---

## Objectif utilisateur

Une heure de visite tapée à Paris ou à New York est celle que le client lit à Dakar.

## Contexte

Réf : **P332.07** du fichier de pistes. « Proposer un créneau » lisait la saisie par `lireLesCreneaux`, donc au fuseau du poste, contre la règle de TCK-590.

## Delta à produire

- [x] `instantDeLaSaisie()` (`lib/visites/heure-de-dakar.ts`) lit une saisie `AAAA-MM-JJTHH:MM` à Dakar.
- [x] La feuille l'emploie pour l'instant envoyé et pour « déjà passé ».

## Critères d'acceptation

- [x] AC1 — Sous `TZ=Europe/Paris`, 15:00 tapé part à 15:00Z.
- [x] AC2 — Sous le même fuseau, une heure à venir à Dakar n'est pas dite passée, et une heure passée l'est.

## Reste à faire

la liste des créneaux libres du bien dans la feuille (V7), et l'heure des créneaux d'intervention, que `lireLesCreneaux` lit volontairement à l'heure du poste

## Hors périmètre

- `lireLesCreneaux` et ses deux autres appelants, inchangés.

## Notes d'implémentation

- À Paris, l'ancienne lecture refusait aussi comme « déjà passée » une heure à venir dans l'heure ou les deux heures.
