---
id: TCK-3277
title: "« Créer mon lien » ne s'offre plus quand l'état du lien d'agenda n'est pas lu"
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
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, agenda, erreurs, pistes]
---

## Objectif utilisateur

Ne pas couper, sans le savoir, l'agenda déjà installé sur son téléphone.

## Contexte

Réf : **P269.07** du fichier de pistes. État du lien en 500 : « Créer mon lien » seul et actif, et ce geste révoque le lien vivant.

## Delta à produire

- [x] État non lu : l'échec et « Réessayer », aucun geste de création.

## Critères d'acceptation

- [x] AC1 — Lecture en 500 : aucun `POST /api/me/calendar-feed` possible.
- [x] AC2 — « Réessayer » rend le lien actif.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- Ablation : 1 rouge sur 1.
