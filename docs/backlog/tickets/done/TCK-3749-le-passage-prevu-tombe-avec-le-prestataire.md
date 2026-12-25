---
id: TCK-3749
title: "Le passage prévu tombe avec le prestataire, et le demandeur l'apprend"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  adr:
    - "docs/adr/0118-interventions-motif-d-annulation-telephone-du-demandeur-et-demande-de-creneau.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, maintenance, notifications, pistes]
---

## Objectif utilisateur

Un locataire n'attend pas un passage que plus personne n'assure.

## Contexte

Réf : **P321.05** du fichier de pistes. Au refus du prestataire, à son retrait et à la fin de sa collaboration, `scheduled_at` restait posé et le demandeur n'en savait rien.

## Décision du porteur

> au refus du prestataire et à son retrait sans remplaçant, `scheduled_at` est vidé et l'ancienne date gardée au journal ; si un passage à venir était annoncé, un avis au demandeur, par les canaux de l'avis de créneau, dit que ce passage n'est plus assuré et qu'une nouvelle date suivra, sans motif ni nom ; une réassignation directe à un autre prestataire garde la date ; tests : refus et retrait, avec et sans créneau à venir, et réassignation ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Code d'avis neuf `maintenance.schedule_dropped` (demande, ancien passage ; cible : la demande), sous l'interrupteur `maintenance_status_changed`, comme l'avis de créneau.
- Journal de l'intervention : clé facultative `previous_scheduled_at` sur l'entrée du refus ou du retrait.

## Contraintes strictes (métier)

- Ni motif, ni nom dans l'avis ; rien si le passage est passé ou absent.
- Une réassignation directe garde la date ; une date neuve fixée dans l'envoi qui retire le prestataire aussi.

## Delta à produire

- [x] `MaintenanceRequestService` : `decline`, `assign(null)` et `unassignProviderFromAgency` vident la date.
- [x] `NotifyMaintenanceParticipants` : l'avis au demandeur.
- [x] Le journal de la fiche affiche la date retirée.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `MaintenanceScheduleChangedNotificationTest`, `FormeDesDatesDeNotificationTest`, `relancer-le-bailleur.tck-2786`.

## Critères d'acceptation

- [x] AC1 — refus et retrait avec un passage à venir : date vidée, un avis au seul locataire, l'ancienne date au journal.
- [x] AC2 — refus et retrait sans passage, ou avec un passage passé : date vide, aucun avis.
- [x] AC3 — réassignation directe : la date reste, aucun avis.

## Hors périmètre

- La demande de créneau en attente, inchangée.
- La confirmation de la date par le nouveau prestataire.

## Notes d'implémentation

- Le bloc d'assignation renvoie l'heure avec le prestataire : la même heure n'est pas une date neuve (`isDirty`), elle tombe.
- Hypothèse : un demandeur qui est aussi donneur d'ordre (le bailleur) ne reçoit que l'avis du refus, selon la règle existante d'un avis par personne.
- Ablation : sans le garde « à venir » et sans `keepSchedule`, 3 tests rougissent.
