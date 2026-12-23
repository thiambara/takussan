---
id: TCK-3278
title: "L'évaluation complète survit à une erreur du fournisseur : les usages joués gardent leur score et leur coût"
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

Une erreur 500 au dernier cas ne fait plus perdre les scores déjà payés : l'écran les montre sous le message d'échec.

## Contexte

Réf : **P274.02** du fichier de pistes. `RunAiEvaluation::suite()` abandonnait tout à la première erreur inattendue, alors qu'il annonce jouer « ce que joue `ai:eval --all` », qui, lui, continue.

## Contraintes strictes (métier)

- L'évaluation finit `failed`, avec le premier `error_code` : une erreur ne passe jamais pour un succès.
- Le coût payé avant l'erreur se lit dans le rapport.

## Delta à produire

- [x] `EvaluationRunner::run()` lève `EvaluationInterrupted` sur une erreur inattendue, avec ce que l'usage a déjà coûté.
- [x] `suite()` nomme l'usage en erreur et joue les suivants ; le rapport se garde sur `failed`.
- [x] `total_cost_usd` additionne aussi les usages interrompus, sans échelle fixe (ADR-0086).
- [x] L'écran affiche le rapport d'un passage échoué ; la confirmation ne cite un dernier coût que pour un passage terminé.

## Critères d'acceptation

- [x] AC1 — Le premier usage lève un 500 après un cas payé → `failed`, `ai.provider_unavailable`, rapport du second lisible, total égal au journal.
- [x] AC2 — Un passage échoué montre son rapport sous le message d'échec, et la confirmation suivante dit « environ 1 $ ».

## Hors périmètre

- Compter l'erreur d'un cas comme l'échec de ce cas.
- Les réponses payées mais inexploitables : P274.09.

## Notes d'implémentation

- L'évaluation d'un candidat échoue toujours à la première erreur ; seul son rapport partiel est désormais gardé, sans effet sur l'affectation (`latestFor` ne lit que les évaluations terminées).
- `handle()` garde un filet général : un candidat illisible en base doit finir `failed`, un test existant le tient.
- Ablation : sans la reprise, le test d'API rougit ; sans la lecture du rapport sur `failed`, celui du front.
