---
id: TCK-3282
title: "Un modèle forcé passe par le même cliquet qu'un modèle affecté, et l'évaluation complète note celui qui répond"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#211-socle-ia"
  models:
    - "docs/models-spec.md#106-aievaluationrun-"
  adr:
    - "docs/adr/0076-le-socle-ia.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-274--console-ia-du-super-admin--réglage-évaluation-et-coût-face-à-ce-que-joue-la-passerelle"
tags: [back, front, ia, super-admin, pistes]
---

## Objectif utilisateur

Le super-admin ne force plus sans le savoir un modèle évalué sous la référence, et le score affiché est celui du modèle qui sert vraiment l'usage.

## Contexte

Réf : **P274.04** du fichier de pistes. L'affectation d'un rôle refusait un modèle sous la référence sans motif ; le forçage, non. L'évaluation complète notait la chaîne du rôle, même quand l'usage forçait un autre modèle.

## Décision du porteur

> l'évaluation complète note le modèle forcé de l'usage, celui que joue la passerelle ; forcer un modèle évalué sous la référence exige le même motif que l'affecter au rôle (422 `ai.evaluation_below_baseline` sans motif), et le motif se garde de la même façon ; un modèle jamais évalué se force comme aujourd'hui, ce que l'ADR prévoit pour l'essayer ; tests : forcé sous la référence sans motif → 422, avec motif → 200, modèle noté égal au modèle joué ; spec : ADR-0076, amendée par la session

## Contraintes strictes (métier)

- Un modèle jamais évalué se force comme avant, pour l'essayer (ADR-0076 § 4).
- Un forçage déjà en place ne se rejuge pas : son plafond doit toujours pouvoir s'abaisser.

## Delta à produire

- [x] `EvaluationRunner::run()` sans candidat lit le réglage de l'usage : `ai:eval` et l'évaluation complète notent le modèle forcé.
- [x] `PATCH admin/ai/usages/{usage}` : 422 `ai.evaluation_below_baseline` sans `override_reason` ; le motif est journalisé.
- [x] « Réglages » ouvre le champ de motif sur ce refus.

## Critères d'acceptation

- [x] AC1 — Forcer un modèle sous la référence sans motif → 422, rien n'est écrit ; avec motif → 200, motif au journal.
- [x] AC2 — L'évaluation complète note le modèle que joue la passerelle.
- [x] AC3 — Le forçage en place et un modèle jamais évalué passent sans motif.

## Hors périmètre

- Rejuger un forçage déjà posé.

## Notes d'implémentation

- Le cliquet regarde chaque rôle que l'usage joue (`rolesOf`) : un modèle forcé remplace aussi la chaîne `vision` d'un usage à captures.
- Le champ de motif suit le modèle refusé : en choisir un autre le referme.
- Ablation : sans le refus ni la lecture du réglage, deux tests d'API rougissent ; sans l'ouverture du motif, celui du front.
