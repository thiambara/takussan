---
id: TCK-3374
title: "« Documents » dit l'échec des profils au lieu d'ouvrir le coffre personnel"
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
    - "docs/features.md#110-documents--contrats"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, resilience, saisie, pistes]
---

## Objectif utilisateur

L'agent dont les profils ne se lisent pas voit l'échec et peut réessayer, au lieu d'un coffre de locataire vide.

## Contexte

Réf : **P284.06** du fichier de pistes. `EspaceDesDocuments` attend la lecture des profils, puis choisit : un échec rendait « pas
d'agence », donc le coffre personnel et « Aucun document ».

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Sans profils lus, ni les documents de l'agence ni le coffre personnel (TCK-2656).

## Delta à produire

- [x] L'échec (`EchecDeLecture`) avant le choix, quand les profils manquent (`lectureManquante`).

## Critères d'acceptation

- [x] AC1 — Profils en 500 : une alerte, aucune requête vers un coffre, pas d'« Aucun document ».
- [x] AC2 — « Réessayer » mène aux documents de l'agence.
- [x] AC3 — Des profils déjà lus dont la relecture tombe ne changent pas l'écran.

## Hors périmètre

- Un compte sans session garde le chemin d'avant.

## Notes d'implémentation

- Rouge avant correctif : aucune alerte, l'écran ouvre le coffre personnel.
