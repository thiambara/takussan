---
id: TCK-3275
title: "Une nuit que l'écran n'a pas pu lire ne se dit plus libre"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, calendrier, reservations, erreurs, pistes]
---

## Objectif utilisateur

Ne pas répondre à un client qu'une nuit est libre parce qu'une lecture a échoué.

## Contexte

Réf : **P269.06** du fichier de pistes. Calendrier du bien, « Nuits du bien » d'une réservation et « Occupation des biens » dessinaient leur grille avec une source en échec.

## Delta à produire

- [x] Calendrier du bien : ni grille ni « Aucune date bloquée » sans les séjours et les blocages ; l'échec des flux importés se dit dans leur section.
- [x] « Nuits du bien » : l'échec des blocages compte comme celui des séjours, et « Réessayer » s'offre.
- [x] « Occupation des biens » : ni lignes ni résumé sans ses biens.

## Critères d'acceptation

- [x] AC1 — Une source en 500 à la fois : aucune nuit dite libre, l'échec et « Réessayer » de cette seule source.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- « Nuits du bien » attend aussi les blocages en cours de lecture : elle comptait les nuits libres sans eux.
- Ablation : 8 rouges sur 8.
