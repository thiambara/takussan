---
id: TCK-3556
title: "Une demande de réservation expirée est datée du jour où elle a expiré"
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [back, front, reservations, pistes]
---

## Objectif utilisateur

Celui qui ouvre une demande expirée lit le jour où elle a expiré, pas une date à venir.

## Contexte

Réf : **P302.03** du fichier de pistes, `retenu · autonome` (A1). L'historique de la fiche lisait `expired_at`, que `BookingResource` n'émettait pas, puis retombait sur `expires_at`. Le délai de l'agence passe d'ordinaire avant cette échéance.

## Delta à produire

- [x] `BookingResource` émet `expired_at`, omis sous un sparse fieldset qui ne le lit pas.
- [x] `BookingDetail` ne date plus l'expiration de l'échéance.
- [x] Contrat de clés et `ressources-de-l-api.ts` mis à jour.
- [x] Tests : `ExpirePendingBookingsJobTest`, `BookingResourceContractTest`, `BookingDetail.sejour.tck-2877.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Demande de 50 h, délai d'agence de 48 h, échéance propre à 5 jours : l'API rend `expired_at` à maintenant et `expires_at` cinq jours plus tard.
- [x] AC2 — La fiche donne le jour réel.
- [x] AC3 — Une demande ancienne sans `expired_at` n'a pas d'événement « Expirée ».

## Hors périmètre

- Dater après coup les demandes expirées avant TCK-596, dont `expired_at` est nul.

## Notes d'implémentation

- Ablation : sans la clé, le test de la tâche et les trois tests du contrat rougissent ; avec le repli sur `expires_at`, le test de la fiche sans `expired_at` rougit.
