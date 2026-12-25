---
id: TCK-3576
title: "Une demande saisie n'expire plus à 7 jours quand l'agence a désactivé l'expiration"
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
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [back, reservations, reglages, pistes]
---

## Objectif utilisateur

Une agence qui a désactivé l'expiration des demandes garde en attente celles qu'elle saisit, comme celles du site public.

## Contexte

Réf : **P304.08** du fichier de pistes. `BookingService::create()` posait une échéance à 7 jours sans lire le réglage de l'agence du bien.

## Décision du porteur (déléguée)

> une demande saisie sans échéance n'en reçoit plus à 7 jours quand l'agence du bien a mis `booking_pending_expiry_hours` à 0 ; une échéance envoyée ou choisie par le client s'applique toujours ; ailleurs, et pour un bien sans agence, les 7 jours restent ; les demandes déjà enregistrées gardent leur échéance ; la fiche d'une demande sans échéance n'en affiche aucune ; le test de TCK-575 se réécrit ; tests : réglage à 0 → `response_deadline` nul, encore en attente à J+8 ; réglage à 0 et date choisie → expire à cette date ; réglage ordinaire ou bien sans agence → inchangé ; ADR-0110 précisé

## Delta à produire

- [x] `BookingExpirationService::echeanceParDefaut()` : 7 jours, ou aucune échéance pour une agence au réglage 0 ; lue par `BookingService::create()`.
- [x] Tests : `BookingResponseDeadlineTest` (le cas de TCK-575 réécrit), `BookingCounterOfferTest`, `BookingDetail.faits-emis.tck-1180.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Réglage à 0, aucune date envoyée : `expires_at` et `response_deadline` nuls, demande encore en attente à J+8 après les deux tâches.
- [x] AC2 — Réglage à 0 et échéance envoyée : la demande expire à cette date.
- [x] AC3 — Réglage ordinaire ou bien sans agence : 7 jours, comme avant.
- [x] AC4 — La fiche d'une demande sans échéance n'en affiche aucune.

## Hors périmètre

- Les demandes déjà enregistrées gardent leur échéance.
- Un écran pour ce réglage.

## Notes d'implémentation

- Ablation : avec `now()->addDays(7)` en place, le test d'AC1 rougit (`expires_at` à J+7).
- L'ADR-0110 portait déjà la précision (amendement du 2026-12-24, point 2) : rien à y écrire.
- `BookingCounterOfferTest` posait le réglage à 0 **avant** de saisir l'offre. Les 48 h de l'ADR ne valant plus que pour une demande qui porte déjà une échéance, le test saisit l'offre d'abord.
- AC4 tenait déjà : le test est une garde (rouge si la ligne « Expire le » se rend sans condition).
