---
id: TCK-3884
title: "Une tâche créée sans assigné revient à son créateur"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#32-task-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [api, crm, tasks, pistes]
---

## Objectif utilisateur

L'agent qui se donne une tâche la retrouve dans « Aujourd'hui », son tableau de bord et ses rappels.

## Contexte

Réf : **P332.01** du fichier de pistes. L'écran affiche « Assignée à : Moi » et n'envoie pas d'assigné ; l'API laissait `assigned_to_id` vide, alors que TCK-083 écrit « `assigned_to_id = creator par défaut` ». Toutes les lectures qui partent de l'assigné la manquaient.

## Delta à produire

- [x] `TaskController::store` : un corps sans assigné prend le créateur, s'il est du personnel actif de l'agence du parent.
- [x] `TaskAuthorizationTest` : la tâche paraît dans les quatre lectures ; le bailleur garde une tâche sans assigné.

## Critères d'acceptation

- [x] AC1 — Sans `assigned_to_id`, ou avec `null`, la tâche d'un agent porte son nom.
- [x] AC2 — Elle est lue par « Aujourd'hui », le tableau de bord, la vue d'équipe et le rappel à 24 h.
- [x] AC3 — Un bailleur qui crée une tâche ne se l'assigne pas.

## Reste à faire

les tâches déjà nées sans assigné, qui ne sont pas reprises

## Hors périmètre

- Les écrans continuent de ne pas envoyer d'assigné : la règle vit dans l'API.

## Notes d'implémentation

- Le créateur se juge par le même prédicat que tout assigné (`PersonnelDeLAgence::estPersonnel`) : un parent sans agence garde une tâche sans assigné.
