---
id: TCK-4048
title: "Le fil dit que le passage n'est plus prévu, et la date de démarrage repart avec le prestataire suivant"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-354--créneau-dune-intervention-quand-son-prestataire-refuse-est-retiré-ou-remplacé"
tags: [api, front, maintenance, messagerie, pistes]
---

## Objectif utilisateur

Les participants du fil apprennent, avec le départ du prestataire, que le passage annoncé ne tient plus ; le rapport de fin d'intervention porte la date de démarrage de celui qui a fait le travail.

## Contexte

Réf : **P354.08** du fichier de pistes.

## Décision du porteur (déléguée)

> deux points : 1) quand le prestataire refuse ou est retiré alors qu'un passage à venir était fixé, l'événement du fil (`maintenance.declined`, `maintenance.unassigned`) porte l'ancienne date sous `previous_scheduled_at`, et la phrase du fil ajoute « Le passage du {date} n'est plus prévu. » ; sans passage, avec un passage dépassé, ou pour un message d'avant, la phrase actuelle ; 2) `started_at` revient à nul quand la fin d'une collaboration rend une intervention à `open`, et le démarrage suivant pose sa propre date ; les interventions déjà enregistrées ne sont pas reprises ; textes en `fr` et `en`, texte français en `wo` ; tests : refus et retrait avec passage à venir, dépassé et absent ; intervention démarrée, collaboration finie, démarrage par le suivant → la date du suivant ; reste : servir `scheduled_at` à l'assistant d'entrée du prestataire invité, que la projection d'ADR-0122 ne prévoit pas

## Contraintes strictes (métier)

- Le fil ne porte la date que si le passage était encore à venir au moment du départ.
- Les interventions déjà enregistrées ne sont pas reprises.

## Delta à produire

- [x] `previous_scheduled_at` dans `data` de `maintenance.declined` et `maintenance.unassigned` (`CodesDuFil`, `SyncMaintenanceConversation`).
- [x] Phrase du fil : « Le passage du … n'est plus prévu. », en `fr`, `en`, français en `wo`.
- [x] `unassignProviderFromAgency` remet `started_at` à nul.

## Critères d'acceptation

- [x] AC1 — Refus et retrait, passage à venir → la date dans l'événement et dans la phrase ; dépassé, absent, ou message d'avant → la phrase actuelle.
- [x] AC2 — Intervention démarrée, collaboration finie, démarrage par le suivant → la date du suivant.

## Hors périmètre

- Reste à faire : servir `scheduled_at` à l'assistant d'entrée du prestataire invité, que la projection d'ADR-0122 ne prévoit pas.

## Notes d'implémentation

- L'avis au demandeur (TCK-3749) et le fil lisent le même jugement, `MaintenanceStatusChanged::passageAVenirTombe()`.
- La fin de collaboration et l'effacement d'un membre passent par `unassignProviderFromAgency` : les deux remettent `started_at` à nul.
- Ablation : la condition « à venir » retirée → 2 rouges ; la remise à nul retirée → 1 rouge.
