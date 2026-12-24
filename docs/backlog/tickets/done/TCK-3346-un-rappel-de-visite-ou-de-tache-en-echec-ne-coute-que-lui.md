---
id: TCK-3346
title: "Un rappel de visite ou de tâche en échec ne coûte que lui"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
    - "docs/models-spec.md#32-task-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, visites, taches, notifications, planification, pistes]
---

## Objectif utilisateur

Un visiteur reçoit son rappel 24 h et 1 h avant sa visite, même si le rappel d'une autre visite échoue au même passage.

## Contexte

Réf : **P282.04** du fichier de pistes. Un envoi qui lève sortait de la boucle, à chaque passage de la fenêtre de dix minutes : les visites suivantes n'étaient jamais rappelées. Même forme pour les tâches. Critère accordé : V7.

## Décision du porteur (déléguée)

> isoler, sans toucher aux fenêtres : dans `SendPropertyVisitReminders`, chaque visite et chaque fenêtre (24 h, 1 h) est traitée à part ; un envoi qui lève est signalé par `report()` avec l'identifiant de la visite, sa marque reste non posée comme aujourd'hui, la boucle continue et le job finit en échec s'il y en a eu un ; même chose par tâche dans `SendTaskDueReminders` ; les bornes (± 5 minutes, 23 à 25 heures) et les textes ne changent pas ; garde : première visite en échec → la seconde est rappelée au même passage, et un échec dans la fenêtre de 24 h n'empêche pas celle de 1 h ; reste : le rattrapage d'un rappel de visite dont la fenêtre est passée, et sa borne

## Reste à faire

> le rattrapage d'un rappel de visite dont la fenêtre est passée, et sa borne

## Hypothèses (mode sans humain)

- L'identifiant accompagne le rapport par le contexte de journal de Laravel : `SafeExceptionContext` ne recopie ni le message ni le contexte propre d'une exception (ADR-0044 § 2).
- Le job finit en échec en relançant la première exception, une fois tout traité.

## Delta à produire

- [x] `App\Support\Jobs\EchecsIsoles` : joue un geste, rapporte son échec avec l'identifiant de l'objet, compte, relance à la fin.
- [x] `SendPropertyVisitReminders` : chaque fenêtre et chaque visite isolées.
- [x] `SendTaskDueReminders` : chaque tâche isolée.
- [x] Tests : `EchecsIsolesTest`, `PropertyVisitWorkflowTest`, `TaskReminderTest`.

## Critères d'acceptation

- [x] AC1 — Première visite en échec : la seconde est rappelée au même passage, la première reste sans marque, et le job lève.
- [x] AC2 — Un échec dans la fenêtre de 24 h n'empêche pas le rappel de 1 h.
- [x] AC3 — L'échec est rapporté avec l'identifiant de la visite, ou de la tâche.
- [x] AC4 — Première tâche en échec : la seconde est rappelée au même passage, et `tasks:send-due-reminders` échoue.
- [x] AC5 — Au passage suivant, seule la visite en échec est rappelée.

## Hors périmètre

- Les bornes des fenêtres et les textes.
- Les autres balayages : P282.01, P282.02 (#1938), P282.03, P282.05, P282.07.

## Notes d'implémentation

- Rouge avant correctif : les deux tests de visite et celui de tâche ne comptaient aucun envoi à l'élément suivant.
- Ablations : visite non isolée → 1 rouge ; fenêtre non isolée → 1 rouge ; échec tu à la fin → 2 rouges ; tâche non isolée → 1 rouge ; rapport sans l'objet → 1 rouge.
- La panne d'une tâche se joue sur `NotificationPreference::retrieved` : `Notification::fake()` appelle `via()`, donc le choix du canal lève là où il lèverait en production.
- La première exception, relancée, est rapportée une seconde fois par le worker, sans l'identifiant.
- `SendLeasePaymentReminders` (#1938, TCK-3344) porte son propre `isoler()` : à rapprocher d'`EchecsIsoles` une fois les deux PR fusionnées.
