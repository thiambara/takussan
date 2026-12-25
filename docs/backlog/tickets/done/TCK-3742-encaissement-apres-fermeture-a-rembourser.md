---
id: TCK-3742
title: "Un paiement arrivé sur une réservation close ou une facture déjà réglée se suit jusqu'à son remboursement"
status: done
phase: P1
family: api
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#6-bookingpayment"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-320--facture-ou-acompte-de-réservation-payé-en-ligne-sans-avis-ni-reçu"
tags: [api, front, paiements, remboursements, pistes]
---

## Objectif utilisateur

Le client débité pour rien sait que son remboursement est en cours, et l'agence a une tâche, un avis juste et un geste pour le constater.

## Contexte

Réf : **P320.02** du fichier de pistes. Un succès tardif s'inscrivait en doublon dans la `metadata` du paiement, et aucun écran ne le lisait.

**Décision du porteur** : validé — l'acompte d'abord, comme TCK-608 pour le loyer : après un encaissement sur une réservation close, le client lit « remboursement en cours », l'agence reçoit une tâche et un avis au texte juste, qui ouvre la réservation, et « Doublon remboursé » l'éteint ; la facture ensuite, de même ; le geste constate un remboursement et n'envoie aucune somme ; tests : annulation puis succès tardif → état client, tâche et geste ; second geste → 409 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `refund_status` d'une réservation close compte les encaissements en double : `pending`, puis `refunded`.
- `duplicate_refund_pending` sur un paiement de réservation et sur une facture ; geste `abilities.refund_duplicate`.
- `POST /api/booking-payments/{id}/duplicate-refunded` et `POST /api/invoices/{id}/duplicate-refunded` {note?} ; 409 `booking_payment.no_duplicate_to_refund`, `invoice.no_duplicate_to_refund`.
- Avis `payment.duplicate_booking_closed` et `payment.duplicate_invoice_cancelled`.

## Contraintes strictes (métier)

- Le geste constate : il n'écrit ni statut, ni montant remboursé, et n'envoie aucune somme.
- Second facteur exigé (`ProtectedActions`), jamais le client ; `bookings.refund` ou le bailleur direct pour une réservation, `payments.refund` pour une facture.

## Delta à produire

- [x] L'état, la tâche, l'avis et le geste d'un paiement de réservation.
- [x] De même pour une facture.
- [x] Le panneau de remboursement de la réservation et la fiche de la facture.

## Critères d'acceptation

- [x] AC1 — Annulation puis succès tardif : le client lit « Remboursement en cours », l'agence a une tâche et un geste.
- [x] AC2 — Le geste clôt la tâche et rend l'état `refunded` ; un second geste → 409.
- [x] AC3 — L'avis dit que la réservation est close et ouvre la réservation.
- [x] AC4 — Facture réglée deux fois : de même, et l'avis ouvre la facture.
- [x] AC5 — Le remboursement du fournisseur éteint aussi la tâche.

## Hors périmètre

- Un second paiement en ligne sur une réservation encore ouverte : l'avis `payment.duplicate` reste le seul signe, le panneau de remboursement ne s'affiche que sur une réservation close.

## Notes d'implémentation

- Une tâche n'admet pas de facture pour objet : celle de la facture tient à la fiche du client, `metadata.invoice_id` la désigne.
- La tâche s'ouvre après la validation de la transaction : la fermeture verrouille la réservation avant ses paiements, le webhook fait l'inverse.
- Une tâche déjà close se rouvre pour l'encaissement suivant.
- Ablations : voir la ligne `Mesure` de P320.02.
