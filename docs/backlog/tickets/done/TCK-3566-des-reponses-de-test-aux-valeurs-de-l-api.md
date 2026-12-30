---
id: TCK-3566
title: "Cinq réponses de test reprennent les statuts et les codes que l'API rend vraiment"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [front, tests, pistes]
---

## Objectif utilisateur

Celui qui relit un test du front y trouve un état que l'API peut rendre.

## Contexte

Réf : **P302.08** du fichier de pistes, `retenu · autonome` (A5). Deux statuts et trois codes de refus posés par des tests n'existent pas côté API. Aucun ne cache de défaut aujourd'hui.

## Reste à faire

> une garde qui refuse, dans les tests, un code de refus que `takussan-api/lang/fr/errors.php` ne connaît pas

## Delta à produire

- [x] `awaiting_approval` pour un reversement, `quote_submitted` pour une intervention.
- [x] `visit.not_scheduled_confirm`, `visit.reschedule_inactive` et `payment.not_payable` pour les refus.

## Critères d'acceptation

- [x] AC1 — Aucune des cinq valeurs inventées ne reste dans `takussan-web/src`.
- [x] AC2 — Les cinq fichiers restent verts.

## Hors périmètre

- Aucun écran ni aucun texte.

## Notes d'implémentation

- `quote_submitted` est entré avec TCK-3552, qui touchait le même fichier.
- Pas d'ablation : aucun comportement ne change, et l'écran ne lit pas ces valeurs.
