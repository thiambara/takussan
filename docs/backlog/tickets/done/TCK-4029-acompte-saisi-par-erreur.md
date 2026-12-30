---
id: TCK-4029
title: "Annuler un acompte saisi par erreur, sans passer par un remboursement"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#6-bookingpayment"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [api, front, reservations, paiements, pistes]
---

## Objectif utilisateur

« Saisi par erreur » annule un paiement de réservation entré à la main, sans reversement constaté ni avis de remboursement.

## Contexte

Réf : **P349.06** du fichier de pistes. La seule correction était un remboursement : il annonçait au client et au bailleur de l'argent rendu qui ne l'avait pas été, et créait un reversement « constaté ». Règle : ADR-0158, points 1 à 5.

## Décision du porteur

> ADR-0158, points 1 à 5 : « Saisi par erreur » annule un acompte entré à la main, distinct du remboursement, avec un motif obligatoire ; ouvert à l'auteur de la saisie jusqu'à la fin du jour de la saisie, à l'heure de l'agence, puis à l'administrateur seul ; la ligne reste, annulée, et ne compte plus ; ni reversement constaté, ni avis de remboursement, mais un avis rectificatif à ceux qui avaient reçu celui de l'encaissement ; l'état de la réservation ne change pas ; un acompte déjà remboursé, même en partie, rapproché, réglé en ligne ou dans un reversement pas encore versé est refusé ; déjà versé au bailleur → reprise ; tests, par la route : auteur le jour même → 200, le lendemain → 403, administrateur → 200, autre agent → 403 ; aucun `Payout`, aucun avis `booking_payment.refunded` ; reste dû recalculé ; vrai remboursement → inchangé ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- L'état de la réservation ne change pas ; le vrai remboursement non plus.
- L'auteur jusqu'à la fin du jour de la saisie, à l'heure du Sénégal, puis l'administrateur seul.

## Delta à produire

- [x] `POST /api/booking-payments/{payment}/annul` (`reason`), `AnnulationDUnAcompte`, `BookingPaymentPolicy::annul`, `booking_payments[].abilities.annul`, événement de journal `booking_payment_annulled`.
- [x] Sur la ligne du paiement, fiche de la réservation : bouton « Saisi par erreur » et geste motivé (`detail/SaisiParErreur.tsx`).
- [x] `PlatformAnyRouteExempt` : les quatre gestes de correction du lot (loyer, pénalité, facture, acompte) sont rangés comme la saisie qu'ils défont.

## Critères d'acceptation

- [x] AC1 — Auteur le jour même → 200 ; le lendemain → 403 ; administrateur → 200 ; autre agent → 403 ; sans motif → 422.
- [x] AC2 — Aucun `Payout`, aucun avis `booking_payment.refunded` ; reste dû recalculé.
- [x] AC3 — Remboursé même en partie, rapproché, réglé en ligne ou dans un reversement pas encore versé → 422.
- [x] AC4 — Déjà versé au bailleur → sa part se reprend.
- [x] AC5 — Vrai remboursement → inchangé.

## Hors périmètre

- Exiger le second facteur sur les gestes de correction : la décision n'en parle pas.

## Notes d'implémentation

- Aucun avis rectificatif : enregistrer un acompte à la main n'en envoie aucun, seul le règlement en ligne avertit. Personne n'est donc à détromper.
- Administrateur = capacité `payments.refund` ; sans agence, le bailleur direct.
- La ligne annulée garde `paid_at` et reste la pièce du reversement déjà versé : son relevé ne change pas.
- `ProtectedActionsCoverageTest` a rougi sur les quatre routes neuves du lot, rangées nulle part : elles suivent `markPaid` (`NON_GARDE`), aucun argent ne sort.
- Ablation : le jour, la reprise et le refus « rapproché » retirés → 3 rouges sur 5.
