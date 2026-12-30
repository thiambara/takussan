---
id: TCK-3945
title: "L'agent désigné d'un bien est prévenu de ses réservations"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, reservation, notifications, collaborateurs, pistes]
---

## Objectif utilisateur

L'agent responsable d'un bien apprend qu'une réservation est demandée ou annulée sur ce bien.

## Contexte

Réf : **P341.01** du fichier de pistes. `BookingStakeholders` ne retenait un collaborateur que si `accepted_at` était rempli, et aucune route ne remplit cette date.

## Décision du porteur (déléguée)

l'agent désigné d'un bien, et tout collaborateur `agent` ou `manager`, reçoit les avis des réservations de ce bien sans que `accepted_at` soit lu : `BookingStakeholders` ne filtre plus dessus pour l'équipe à prévenir (demande, annulation, expiration, contre-offre, import de calendrier, suivi d'un paiement) ; « encore personnel de l'agence » et les deux rôles restent exigés ; le choix de la personne à qui revient la tâche de remboursement garde sa règle actuelle ; aucune migration, aucun texte neuf ; tests : agent désigné par `PUT /api/properties/{id}/assigned-agent`, jamais par fabrique → il reçoit `booking.created` et `booking.cancelled` ; parti de l'agence ou `viewer` → rien ; la tâche de remboursement va à la même personne qu'avant ; reste : noter cet agent (l'ADR-0043 exige `accepted_at`, décision du porteur du 2026-10-23), l'agenda et la quittance qu'un collaborateur ouvre (V2), la tâche de remboursement (V1), qui attendent le porteur

## Reste à faire

noter cet agent (l'ADR-0043 exige `accepted_at`, décision du porteur du 2026-10-23), l'agenda et la quittance qu'un collaborateur ouvre (V2), la tâche de remboursement (V1), qui attendent le porteur

## Contraintes strictes

- « Encore personnel de l'agence » et les rôles `manager` et `agent` restent exigés.
- La tâche de remboursement revient à la même personne qu'avant.
- Aucune migration, aucun texte neuf.

## Delta à produire

- [x] `BookingStakeholders` : l'équipe à prévenir ne lit plus `accepted_at` ; `collaborateursAcceptes()` garde l'ancienne règle, pour la seule tâche de remboursement.
- [x] Tests : `BookingRequestNotificationTest`, `BookingRefundTaskTest` ; la date posée à la main sort de deux autres tests d'avis.

## Critères d'acceptation

- [x] AC1 — agent désigné et gestionnaire ajoutés par leurs routes : `booking.created` et `booking.cancelled` reçus.
- [x] AC2 — agent suspendu, `viewer` : rien.
- [x] AC3 — un collaborateur jamais accepté ne reçoit pas la tâche de remboursement, qui va à l'administrateur.

## Notes d'implémentation

- Avant : seul le bailleur recevait `booking.created`. Ablation de la borne de la tâche : le test de l'AC3 rougit.
- `SuiveursDuPaiement` ne se replie sur les administrateurs que sans personnel parmi les personnes prévenues : avec un agent désigné, il ne s'y replie plus.
- L'ancien test affirmait qu'une collaboration « non acceptée » n'est pas prévenue : cette assertion est retirée, la décision la renverse.
