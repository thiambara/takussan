---
id: TCK-3353
title: "Un bien loué hors ligne dit qu'il faut le repasser « Disponible »"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [front, biens, i18n, pistes]
---

## Objectif utilisateur

L'agence sait que c'est à elle de remettre en ligne un bien redevenu vacant.

## Contexte

Réf : **P279.04** du fichier de pistes, `validé (délégué)`. Critère accordé : V7 (texte métier). Aucun code ne repasse un bien « Disponible » à la fin d'un bail.

## Décision du porteur (déléguée)

> corriger la phrase : `status_rented` devient « Loué — à repasser « Disponible » quand il se libère. » (`en` : « Rented — set it back to “Available” once it is vacant. », texte français en `wo`), à la fiche comme dans la liste ; aucun changement de statut automatique, et les tests de TCK-2678 qui citent l'ancienne phrase suivent ; reste : proposer la remise en ligne à la fin du bail

## Reste à faire

Proposer la remise en ligne à la fin du bail.

## Contrat de données

Aucun changement : le motif `status_rented` de `offline_reasons` garde son code.

## Delta à produire

- [x] La phrase de `status_rented`, en `fr` et `en` ; `wo` porte le français.
- [x] Les tests de TCK-2678 et TCK-2638 qui citaient l'ancienne phrase.

## Critères d'acceptation

- [x] AC1 — La pastille et l'onglet de la fiche, et la carte de la liste, lisent « Loué — à repasser « Disponible » quand il se libère. »
- [x] AC2 — Aucun statut ne change tout seul.

## Hors périmètre

- Un bouton ou un avis à la fin du bail.

## Notes d'implémentation

- Aucun test neuf : les quatre qui citaient l'ancienne phrase sont passés au nouveau texte et ont rougi avant le changement.
