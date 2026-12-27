---
id: TCK-3900
title: "Un geste sur une tâche, ou un contact noté, relit partout où il se lit"
status: done
phase: P1
family: front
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
tags: [front, crm, tasks, pistes]
---

## Objectif utilisateur

Une tâche ou un contact enregistré quelque part ne reste pas périmé ailleurs pendant cinq minutes.

## Contexte

Réf : **P332.09** du fichier de pistes. Chaque écran écrivait sa part des relectures : « Tâches » oubliait la fiche du client, la fiche oubliait « Tâches » et l'agenda, un contact noté depuis un fil ne relisait rien.

## Delta à produire

- [x] Une règle, `relecturesDUneTache(customerId?)` (`lib/queries/relectures-des-taches.ts`), employée par créer, modifier, supprimer, cocher et reporter, le panneau et le fil de la fiche, le compte rendu d'une visite et « Reporter » du pipeline.
- [x] `useConsignerGesteDuClient` relit le fil du client.
- [x] `createTask` et `setTaskDone` (`agent-crm.ts`), sans appelant, sont retirées.

## Critères d'acceptation

- [x] AC1 — Tout geste sur une tâche de client périme « Tâches », « Ma journée », l'agenda, puis les tâches, l'activité et le fil de sa fiche.
- [x] AC2 — Une tâche rattachée à un bien ne périme aucune fiche client.
- [x] AC3 — Un contact noté depuis une conversation périme le fil du client.

## Hors périmètre

- La colonne et la « prochaine action » du pipeline après une tâche créée ailleurs : non relevées par la piste.

## Notes d'implémentation

- Modifier, supprimer, cocher et reporter ne connaissent que la tâche : ils périment toutes les fiches, et seule celle qui est affichée se relit.
- « Reporter » du pipeline avait le même oubli ; il n'était pas dans le constat.
- Le test du pipeline remplaçait tout le module `agent-crm` : la règle y levait, et l'erreur était avalée par le `catch` du geste. Il garde maintenant le vrai module.
