---
id: TCK-3478
title: "Encaisser et rembourser une réservation exigent l'espace ouvert de son agence"
status: done
phase: P1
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#6-bookingpayment"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, reservations, paiements, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

Le personnel de plusieurs agences n'écrit de l'argent que dans l'agence qu'il a ouverte.

## Contexte

Réf : **P290.04** du fichier de pistes, `validé`. Critères accordés : V1 (écriture de paiements) et V2 (refus neuf à un compte qui détient ce droit dans l'autre agence). ADR-0031, amendement du 2026-12-24, point 2, déjà écrit par la session : il remplace le choix de TCK-596.

## Décision du porteur

> encaisser, confirmer et rembourser une réservation exigent l'espace ouvert de son agence, dans la seule branche du personnel (`BasePolicy::dansLEspaceDe`) ; bailleur direct, client payeur et console inchangés ; tests : espace B → 403 et aucun paiement, espace A → 201 et 200, bailleur, client et console → comme aujourd'hui ; spec : ADR-0031 § 1, écrite ou amendée par la session

## Contrat de données

- `POST /api/bookings/{id}/payments` et `POST /api/booking-payments/{id}/refund` : 403 pour le personnel de l'agence de la réservation dont l'espace ouvert est celui d'une autre agence. `abilities.record_payment` et `abilities.refund` suivent.

## Delta à produire

- [x] `BookingMoneyAccess::isStaff` juge le personnel sous l'espace ouvert.
- [x] Tests : deux cas dans `BookingPaymentRefundAuthorizationTest`.

## Critères d'acceptation

- [x] AC1 — Espace d'une autre agence : encaisser, confirmer et rembourser rendent 403, aucun paiement créé ni changé.
- [x] AC2 — Espace de l'agence de la réservation : 201, puis 200 aux deux autres gestes.
- [x] AC3 — Bailleur direct sous l'espace d'une autre agence : 201 et 200.
- [x] AC4 — Client payeur et console : inchangés, tests existants verts.

## Hors périmètre

- La confirmation, que `BookingPolicy::validate` refusait déjà depuis un autre espace : le test la garde.

## Notes d'implémentation

- La règle passe par `AgenceDuLecteur::personnel`, la branche même de la fiche (`ReservationsLisibles`) : personnel de l'agence ET espace ouvert, soit `dansLEspaceDe` ajouté à l'ancien prédicat.
- Ablation : ancien prédicat rendu, 1 rouge ; branche du bailleur retirée du remboursement, 5 rouges.
