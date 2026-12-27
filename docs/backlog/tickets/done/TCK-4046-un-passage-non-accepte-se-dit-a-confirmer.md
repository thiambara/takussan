---
id: TCK-4046
title: "Un passage que le prestataire n'a pas accepté se dit « à confirmer », et l'avis qu'il reçoit porte la date"
status: done
phase: P1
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
tags: [api, front, maintenance, notifications, pistes]
---

## Objectif utilisateur

Le prestataire lit la date dans l'avis qui lui confie l'intervention ; le locataire et le bailleur ne lisent pas comme acquis un passage que personne n'a accepté.

## Contexte

Réf : **P354.05** du fichier de pistes. À la réassignation, la date reste (décision du porteur, TCK-3749), mais l'avis au remplaçant la taisait, et deux écrans le disaient engagé.

## Décision du porteur (déléguée)

> 1) quand l'intervention confiée garde ou reçoit un passage à venir, l'avis au prestataire est une variante datée, `maintenance.assigned_scheduled`, comme `step_assigned_scheduled` l'est déjà pour le demandeur : même titre, même famille, mêmes réglages et même bouton que `maintenance.assigned`, avec « Une intervention vous est confiée à {bien}. Passage prévu le {date}. Acceptez-la ou refusez-la depuis sa fiche. » ; sans passage, ou passage dépassé, l'avis actuel ; 2) tant que le prestataire n'a pas accepté (`accepted_at` nul, intervention non commencée), la carte « En cours » du locataire dit « Passage prévu {jour} à {heure}, à confirmer par {nom}. » au lieu de « {nom} passe … », et l'accueil du bailleur « passage prévu {jour} à {heure}, à confirmer par {nom} » au lieu de « {nom} intervient … » ; `accepted_at` est ajouté aux colonnes que ces deux lectures demandent ; une fois acceptée ou commencée, les phrases actuelles ; la date reste gardée à la réassignation, et l'avis au locataire ne change pas ; textes en `fr` et `en`, texte français en `wo` ; tests : avis avec passage à venir, dépassé et absent ; chaque écran avant et après l'acceptation, et sur une intervention commencée

## Contraintes strictes (métier)

- La date reste gardée à la réassignation ; l'avis au locataire ne change pas.
- La variante datée garde la famille, les réglages et le bouton de `maintenance.assigned`.

## Delta à produire

- [x] `NotificationCode::MaintenanceAssignedScheduled`, choisi par `NotifyMaintenanceParticipants` quand le passage est à venir.
- [x] Carte « En cours » du locataire et accueil du bailleur : la phrase « à confirmer », et `accepted_at` dans les deux lectures.
- [x] Textes `fr`, `en`, français en `wo`, côté API et côté front.

## Critères d'acceptation

- [x] AC1 — Passage à venir, gardé ou fixé dans le même envoi → avis daté ; dépassé ou absent → avis actuel.
- [x] AC2 — Les deux écrans : non acceptée → « à confirmer par » ; acceptée ou commencée → phrases actuelles.

## Hors périmètre

- Un passage dépassé gardé à la réassignation (P354.03, au porteur).

## Notes d'implémentation

- « Commencée » se lit au statut : une intervention démarrée par l'agence n'a pas toujours d'`accepted_at`.
- Sur l'accueil du bailleur, la phrase ouvre la ligne : elle prend la majuscule de ses voisines (« Passage à fixer »).
- La lecture partagée du bailleur demande `accepted_at` : ses autres écrans la reçoivent sans s'en servir.
- Ablation : la condition « à venir » retirée → 1 rouge ; la condition « non commencée » retirée → 2 rouges.
