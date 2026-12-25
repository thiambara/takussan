---
id: TCK-3611
title: "La clôture d'office d'une intervention rend le temps d'une suspension"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3607]
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, front, maintenance, suspension, pistes]
---

## Objectif utilisateur

Le demandeur garde ses sept jours pour contester une intervention, même si l'agence a été suspendue entre-temps.

## Contexte

Réf : **P295.03** du fichier de pistes. ADR-0048, amendement du 2026-12-25, point 1.

## Décision du porteur

> aucune clôture d'office tant que l'agence est `suspended`, puis le délai de sept jours repoussé de la durée réelle de la suspension, calculé en un seul endroit que lisent la tâche et `auto_close_at` ; contester reste refusé (423) jusqu'à la levée, et l'écran ne promet plus la clôture dans l'intervalle ; tests : intervention terminée, suspension de dix jours, levée → elle se conteste encore, puis se clôt au nouveau terme ; spec : ADR-0048, écrite ou amendée par la session

## Contraintes strictes (métier)

- Le temps rendu se calcule en un seul endroit : `App\Services\Agency\TempsDeSuspension`.
- Contester reste 423 pendant la suspension.

## Delta à produire

- [x] `TempsDeSuspension::echeanceRendue()`.
- [x] `MaintenanceQueue::clotureDOffice()`, lue par `maintenance:auto-close` et par `auto_close_at`.
- [x] Les deux écrans du demandeur ne promettent la clôture que si l'API la date.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Suspendue : pas de clôture, `auto_close_at` nul, contester → 423.
- [x] AC2 — Suspension de dix jours levée : la demande se conteste, puis se clôt au terme repoussé de dix jours.
- [x] AC3 — Agence jamais suspendue : sept jours, inchangé.

## Hors périmètre

- Les droits rendus au demandeur pendant la suspension : P295.05.

## Notes d'implémentation

- Une suspension n'est datée que dans le journal d'activité ; `TempsDeSuspension` l'y lit plutôt que d'ajouter des colonnes. Une seconde suspension sans levée n'en ouvre pas une autre ; une suspension en cours n'a pas de durée, l'appelant juge d'abord `estSuspendue()`.
- La tâche garde sa présélection SQL sur sept jours : le terme repoussé est toujours plus tardif, rejugé ligne par ligne.
- `auto_close_at` coûte deux requêtes par demande `completed` d'une page ; aucune pour les autres statuts.
- `MaintenanceResolutionResponse` promettait « 7 jours » en dur ; il lit `auto_close_at`, comme « Mes demandes ». Sa promesse sort donc du recensement `promesses-de-delai.test.ts`. En wolof, la phrase est seulement raccourcie.
- Ablation : sans le jugement de la tâche et de `auto_close_at`, les 2 tests neufs sont rouges ; avec, 92 verts sur les six classes jouées.
