---
id: TCK-3392
title: "Le filtre par étiquette reste visible et effaçable quand les étiquettes ne se lisent pas"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

L'agent dont la liste de clients est filtrée par étiquette le voit et peut retirer le filtre, même si les étiquettes de l'agence n'ont pas pu être lues.

## Contexte

Réf : **P286.07** du fichier de pistes. Une panne valait « l'agence n'a aucune étiquette » : sous `?tags=VIP`, le bouton perdait son compte et « Tout effacer », alors que la liste restait filtrée. Une agence qui n'a plus d'étiquette rendait le même écran.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- « Aucune étiquette » est réservé à l'agence qui n'en a pas (TCK-2890, AC8).
- Chaque filtre posé se voit et s'efface (TCK-2590).

## Delta à produire

- [x] La liste des clients et le pipeline passent `null` quand les étiquettes n'ont pas pu être lues.
- [x] Liste : le compte, les étiquettes posées et « Tout effacer » suivent l'URL, pas la lecture.
- [x] Liste et pipeline disent l'échec dans le menu (`EchecDuRendu`, TCK-3380).

## Critères d'acceptation

- [x] AC1 — `?tags=VIP`, étiquettes illisibles ou absentes : « Étiquettes · 1 », VIP cochée et « Tout effacer ».
- [x] AC2 — Étiquettes illisibles : une alerte et « Réessayer », jamais « Aucune étiquette ».
- [x] AC3 — Pipeline : l'échec se dit, et « Toutes les étiquettes » retire toujours le filtre.

## Hors périmètre

- Reste à faire : la fiche d'un client perd ses suggestions d'étiquettes sans le dire quand la même lecture échoue.

## Notes d'implémentation

- Une étiquette posée que l'agence ne connaît plus s'affiche désormais aussi quand d'autres sont lues : le compte la comptait déjà, sans la montrer.
- Ablation du filtre, de la barre du pipeline et des deux pages : six cas rouges sur vingt-quatre.
