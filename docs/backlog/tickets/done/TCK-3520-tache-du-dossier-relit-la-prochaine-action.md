---
id: TCK-3520
title: "Une tâche cochée ou ajoutée au dossier relit la prochaine action"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2588, TCK-2589]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-298--geste-réussi-quune-page-rendue-au-serveur-ne-montre-pas"
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent qui coche une tâche du client ne la relit plus comme prochaine action à faire.

## Contexte

Réf : **P298.05** du fichier de pistes. La carte « Prochaine action » lit sa tâche dans la fiche servie par la page ; le panneau des tâches ne relisait que ses propres requêtes.

## Delta à produire

- [x] Au succès d'une tâche cochée, décochée ou ajoutée dans le dossier, la page se relit.

## Critères d'acceptation

- [x] Tâche cochée : la page se relit une fois.
- [x] Tâche ajoutée : la page se relit une fois.
- [x] Tâche refusée : le refus se dit, la page ne se relit pas.

## Hors périmètre

- La tâche écrite en tête du fil : elle n'a pas de date, elle n'est jamais la prochaine action.

## Notes d'implémentation

- Le panneau n'est monté que dans le dossier de la fiche ; son commentaire parlait encore du tiroir du pipeline, il est corrigé.
- Avant le correctif, les deux gestes étaient rouges (`refresh` 0 fois).
