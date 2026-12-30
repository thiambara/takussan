---
id: TCK-3761
title: "Une demande de séjour expire au plus tard le soir de l'arrivée, et ne s'accepte plus le jour du départ"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-325--deux-échéances-sur-le-même-objet-dont-la-plus-courte-défait-la-plus-longue"
tags: [backend, booking, stay, expiration, pistes]
---

## Objectif utilisateur

Un client n'apprend plus après coup que son séjour est « accepté », et l'agence ne peut plus accepter un séjour déjà fini.

## Contexte

Réf : **P325.04** du fichier de pistes. Le délai de réponse se comptait depuis le dépôt, sans regarder les dates du séjour ; confirmer ne jugeait que le statut et les nuits prises.

## Décision du porteur

> confirmer un séjour est refusé dès que le jour du départ est atteint, par un code propre, jugé dans `abilities.confirm` et relu sous le verrou ; refuser reste ouvert ; l'échéance de réponse d'un séjour ne dépasse pas la fin du jour d'arrivée, heure de Dakar, dans `responseDeadline()` et dans les tâches ; au seuil 0, l'échéance reste absente ; tests : demande du jour pour le jour → échéance le soir même ; confirmer le jour du départ → 422 et aucun avis ; seuil 0 → aucune expiration ; séjour à venir → inchangé ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `BookingExpirationService::responseDeadline()` : borne à la fin du jour d'arrivée, heure de Dakar, pour un séjour qui a déjà une échéance.
- [x] Les deux tâches (seuil d'agence, `ExpireBookings` pour un bien sans agence) ferment le séjour à cette même borne.
- [x] `GestesDeLaReservation::conflitALaConfirmation()` : 422 `booking.stay_ended` dès le jour du départ ; lu par `abilities.confirm` et rejugé sous le verrou.
- [x] Texte `errors.booking.stay_ended` en `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] Demande du jour pour le jour → échéance le soir même, et la tâche la ferme (avec et sans agence).
- [x] Confirmer le jour du départ → 422, aucun avis ; refuser reste ouvert.
- [x] Seuil 0 → aucune expiration, échéance absente.
- [x] Séjour à venir → inchangé.

## Hors périmètre

- Les séjours déjà confirmés trop tard.
- Les autres gestes sur un objet dont la date est passée : angle 359.

## Notes d'implémentation

- `response_deadline` dépend maintenant de `start_date` : `CHAMPS_DE_L_ECHEANCE` la porte, sinon une liste à champs choisis rendrait une échéance sans la borne. Le front la demandait déjà.
- Un séjour sans agence dont `expires_at` est nul reste sans échéance, comme avant.
- Ablations : la borne → 2 rouges ; chacune des deux tâches → 1 rouge ; le refus → 1 rouge.
