---
id: TCK-3446
title: "Planificateur : une tâche retirée du code se dit « Retirée » et sort des comptes"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#61-scheduledtaskrun-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [back, front, super-admin, planificateur, pistes]
---

## Objectif utilisateur

L'opérateur ouvre le planificateur sans y retrouver, à chaque visite, l'échec d'une tâche qui n'existe plus.

## Contexte

Réf : **P292.04** du fichier de pistes (angle 292). Une tâche absente du planificateur gardait l'état de son dernier statut : « en échec » ou « en cours » sans fin, comptée dans `meta` et sous « À regarder ».

### Décision du porteur (déléguée)

> une tâche absente du planificateur reste visible sous un état neutre « Retirée » : quand l'instantané des tâches planifiées est frais, qu'il ne contient pas la tâche et que le dernier passage de celle-ci lui est antérieur, l'API rend `state: retired` ; cette tâche ne compte ni dans `on_time`, `late`, `failed`, `never_run` et `running`, ni sous « À regarder », et se range en dernier ; elle reste dans `meta.total` et sous « Toutes », avec ses derniers passages et son dernier statut ; instantané absent ou périmé, ou passage plus récent que lui : rien ne change ; aucune ligne de `scheduled_task_runs` n'est supprimée

## Delta à produire

- [x] `ScheduledTaskInspector` : l'état `retired`, sur un instantané frais relevé après le dernier passage.
- [x] Écran : pastille neutre « Retirée », rangée en dernier, hors de « À regarder » ; « · échec » reste près de la date.
- [x] Tests dans `PlanificateurEtatDesTachesTest` et `planificateur.tck-3072.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Instantané frais, trois tâches absentes (échouée, en cours, terminée) : `retired`, dernier statut et passages gardés, comptées dans `total` seul.
- [x] AC2 — Passage plus récent que l'instantané, ou instantané périmé : l'état vient du dernier statut, comme avant.
- [x] AC3 — À l'écran : « Retirée », en dernier sous « Toutes », absente de « À regarder ».

## Hors périmètre

- La purge de `scheduled_task_runs`.

## Notes d'implémentation

- « Relevé après le dernier passage » est comparé à l'heure de l'instantané, pas à maintenant : une tâche neuve déployée entre deux relevés (dix minutes) se lirait sinon « Retirée ».
- La colonne « Dernière » lit le dernier statut d'une tâche retirée : sans cela, l'échec disparaîtrait de la ligne en même temps que de l'état.
- Ablation : avant le correctif, les 2 tests neufs de l'API rougissent ; condition de date retirée, ou fraîcheur ignorée, `test_sans_preuve_du_retrait…` rougit ; rang ou « · échec » retiré, le test de l'écran rougit.
