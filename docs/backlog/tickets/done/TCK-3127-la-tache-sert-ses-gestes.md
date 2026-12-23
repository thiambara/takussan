---
id: TCK-3127
title: "La tâche sert ses gestes : le remplaçant d'un absent peut la modifier à l'écran"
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
  models:
    - "docs/models-spec.md#32-task-"
  adr:
    - "docs/adr/0035-l-absence-est-une-delegation-qui-n-accorde-rien.md"
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, front, taches, abilities, pistes, adr-0139]
---

## Objectif utilisateur

L'agent qui remplace un absent coche, reporte et réassigne ses tâches depuis l'écran « Tâches ».

## Contexte

Réf : **P257.05** du fichier de pistes.

`TaskPolicy::update` accorde la modification au remplaçant (ADR-0035 § 3). L'écran jugeait lui-même, sur l'assigné et le
créateur : le remplaçant lisait la tâche sans aucun geste.

## Contraintes strictes (métier)

- ADR-0035 § 3 : le remplaçant lit et met à jour, il ne supprime jamais.
- ADR-0139 : l'aptitude est le verdict du geste ; une liste ne la porte que demandée (§ 5).
- Aucune requête par tâche dans la liste.

## Delta à produire

- [x] `GestesDeLaTache` : `update` et `delete`, pour une tâche et pour une page.
- [x] `TaskController` : `abilities` sur la fiche, la création et la modification ; `include=abilities` sur la liste.
- [x] Front : `peutModifier` et `peutSupprimer` retirés, `abilities` lue par la page et par la feuille de la tâche.

## Critères d'acceptation

- [x] AC1 — En période, le remplaçant reçoit `update` vrai et `delete` faux, sur la fiche, dans la liste et en réponse du geste.
- [x] AC2 — Hors période, il reçoit deux refus, et le `PUT` rend 403.
- [x] AC3 — Le surcoût d'`include=abilities` ne dépend pas du nombre de tâches.
- [x] AC4 — À l'écran, les gestes suivent `abilities` ; sans elle, aucun n'est offert.

## Hors périmètre

- « Ma journée » : elle ne lit que les tâches assignées à l'appelant, donc modifiables.

## Notes d'implémentation

- La liste relit les tâches par leur clé avec `TachesLisibles::restreindre`, la forme SQL de `participe` : une liste réduite
  (`fields[tasks]=id,title`) ne porte pas les colonnes dont le verdict dépend. Un verdict par ligne sur ces lignes
  réduites est faux, en plus d'être cher (75 requêtes de surcoût au lieu d'un nombre fixe).
- Ablation : `delete` accordé à tout participant, rouge ; verdict jugé ligne par ligne, les deux tests rouges ;
  règle de l'écran remise, le cas du remplaçant rouge.
