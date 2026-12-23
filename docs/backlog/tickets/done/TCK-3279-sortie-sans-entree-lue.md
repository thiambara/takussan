---
id: TCK-3279
title: "Un état des lieux de sortie ne part plus du modèle quand l'entrée signée n'est pas lue"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, etats-des-lieux, erreurs, pistes]
---

## Objectif utilisateur

Comparer la sortie à l'entrée signée, sans pièce perdue.

## Contexte

Réf : **P269.08** du fichier de pistes. Liste ou détail de l'entrée en 500 : l'écran proposait les pièces du modèle, et « Commencer » créait une sortie sans `from_inventory_id`.

## Delta à produire

- [x] En sortie, entrée non lue : ni pièces, ni modèle, ni compte ; l'échec et « Réessayer ».
- [x] « Commencer » fermé sur l'échec, et tant que les pièces se lisent.

## Critères d'acceptation

- [x] AC1 — Liste ou détail en 500 : aucun `POST /api/inventories`.
- [x] AC2 — Une entrée ne dépend pas de cette lecture.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- « Commencer » était aussi actif pendant la lecture de l'entrée, si le modèle arrivait avant elle : même `POST` fautif, fermé de même.
- Ablation : 3 rouges sur 3.
