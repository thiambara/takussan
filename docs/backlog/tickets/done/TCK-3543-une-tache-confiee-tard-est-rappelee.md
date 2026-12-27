---
id: TCK-3543
title: "Une tâche confiée à moins d'un jour de son échéance est rappelée à celui qui doit la faire"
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
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#32-task-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, crm, taches, rappels, pistes]
---

## Objectif utilisateur

Celui à qui un collègue confie une tâche pour le lendemain matin en est prévenu avant qu'elle soit due.

## Contexte

Réf : **P299.06** du fichier de pistes, `validé (délégué)`. Critère accordé : V7. Le rappel ne vise que les tâches dues dans 23 à 25 heures : une tâche confiée ou réassignée plus tard a déjà passé la fenêtre, ce qui contredit TCK-1529 pour la réassignation.

## Décision du porteur (déléguée)

> une tâche ouverte, non échue et due dans moins de 23 h est rappelée à son assigné au passage horaire suivant, une seule fois, quand une autre personne que lui l'a créée pour lui, la lui a réassignée ou en a changé l'échéance ; créée, prise ou reportée par l'assigné lui-même à moins de 23 h, elle n'est pas rappelée, comme aujourd'hui ; la fenêtre de 23 à 25 h ne change pas ; mêmes canaux, mêmes préférences et mêmes exclusions (compte bloqué, assigné hors du personnel) ; aucune migration ; sous 23 h, la phrase de l'e-mail devient « Votre tâche « :title » est due le :datetime. » (`en` : « Your task ":title" is due on :datetime. » ; `wo` : le texte français), par une clé neuve ; tests : créée à 15 h pour le lendemain 9 h et confiée à un collègue → un rappel, un seul ; réassignée 16 h avant → un rappel au nouvel assigné, aucun de plus à l'ancien ; reportée par soi au lendemain 9 h → aucun ; reste : la réassignation par la passation d'un agent, qui n'émet pas d'événement, et le rattrapage d'un rappel dont la fenêtre est passée pendant une panne du planificateur

## Reste à faire

> la réassignation par la passation d'un agent, qui n'émet pas d'événement, et le rattrapage d'un rappel dont la fenêtre est passée pendant une panne du planificateur

## Delta à produire

- [x] `Task::booted()` pose `metadata.entrusted_late` quand un autre que l'assigné fixe l'échéance ou l'assigné à moins de 24 h, et la retire sinon.
- [x] `SendTaskDueReminders` rappelle aussi ces tâches, non échues, au passage suivant.
- [x] `notifications.task_due_reminder.intro_soon`, en `fr` et `en` ; `wo` porte le texte français.
- [x] Tests : `TaskReminderTest`.

## Critères d'acceptation

- [x] AC1 — Créée à 15 h pour le lendemain 9 h et confiée à un collègue : un rappel, un seul.
- [x] AC2 — Réassignée 16 h avant : un rappel au nouvel assigné, aucun de plus à l'ancien. Échéance avancée par un autre : un rappel.
- [x] AC3 — Créée, prise ou reportée par l'assigné lui-même au lendemain 9 h : aucun.
- [x] AC4 — Sous 23 h, l'e-mail dit la date et non « demain » ; la fenêtre de la veille ne change pas.

## Hors périmètre

- `docs/models-spec.md` § 32 ne nomme pas encore `entrusted_late` : à reporter par `/sync-specs`.

## Notes d'implémentation

- La marque se pose sous 24 h et non 23 : le balayage est horaire, une tâche confiée 23 h 20 avant pouvait passer entre les deux fenêtres. Un seul rappel part, la marque d'envoi étant commune.
- La phrase se choisit au rendu de l'e-mail, pas à l'envoi du rappel : un message déjà en file reste lisible.
- Un geste sans auteur connecté (tâche ouverte par le système) ne pose pas de marque ; aucune de ces tâches n'a d'échéance aujourd'hui.
- Ablation, un rouge chacune : auteur non comparé à l'assigné, seuil à 23 h, échues comprises, marque non lue par le balayage.
