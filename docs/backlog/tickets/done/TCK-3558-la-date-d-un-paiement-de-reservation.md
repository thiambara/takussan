---
id: TCK-3558
title: "La liste des paiements d'une réservation donne la date du règlement"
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
    - "docs/models-spec.md#6-bookingpayment"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [front, reservations, paiements, pistes]
---

## Objectif utilisateur

Celui qui ouvre une réservation lit le même jour de paiement dans la liste et dans l'historique.

## Contexte

Réf : **P302.04** du fichier de pistes, `retenu · autonome` (A1). La ligne lisait `payment_date`, que l'API n'émet pas, puis retombait sur `created_at`. L'API rend `paid_at` (TCK-1180), que l'historique lisait déjà.

## Delta à produire

- [x] `BookingDetail` : la ligne lit `paid_at`, à défaut `created_at`.
- [x] `payment_date` et `confirmed_date` quittent le type `BookingPayment`, l'historique et les tests.
- [x] Tests : `BookingDetail.sejour.tck-2877.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Un acompte ouvert le 3 et payé le 9 se lit au 9, dans la liste comme dans l'historique.
- [x] AC2 — Une ligne non réglée garde la date de son ouverture.

## Hors périmètre

- La garde qui empêche une telle clé de revenir : TCK-3560.

## Notes d'implémentation

- Ablation : la ligne relue sur `created_at` seul fait rougir le test de l'acompte. Les quatre fichiers qui posaient `payment_date` posent `paid_at`.
