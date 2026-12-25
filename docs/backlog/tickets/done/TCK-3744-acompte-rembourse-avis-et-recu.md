---
id: TCK-3744
title: "Un acompte remboursé prévient le client et le bailleur, et garde son reçu"
status: done
phase: P1
family: api
estimate: S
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
tags: [api, front, paiements, remboursements, notifications, pistes]
---

## Objectif utilisateur

Le client apprend que son argent lui est rendu, et garde une pièce qui dit combien.

## Contexte

Réf : **P320.03** du fichier de pistes. Seul le loyer remboursé prévenait (TCK-2320) ; le reçu d'un acompte rendait 422 une fois tout remboursé, et n'en disait rien avant.

**Décision du porteur** : validé — un avis au client par remboursement d'acompte, au montant rendu cette fois, sur les deux chemins (fournisseur et geste de l'agence), par cloche et e-mail, sans SMS ; le bailleur prévenu comme pour un loyer (TCK-2320) ; le reçu servi aussi à l'état `refunded`, avec « Remboursé : <somme> » dès qu'une somme est rendue, partielle comprise, et « Acquittée » remplacé par « Remboursée » si tout est rendu ; `aRegler` inchangé ; tests : les deux chemins, total et partiel, un seul avis après rejeu ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Événement `BookingPaymentRefunded` (part neuve), émis par le webhook et par `BookingPaymentService::refund`.
- Avis `booking_payment.refunded` {amount, reference, property} et `booking_payment.refunded_landlord` {+ customer}, cible `booking`.
- `GET /api/booking-payments/{id}/receipt` : servi pour `paid` et `refunded` ; 422 `booking_payment.receipt_unpaid` sinon.

## Contraintes strictes (métier)

- Le montant de l'avis est celui rendu CETTE fois, jamais le cumul ; un rejeu n'en envoie pas.
- Le bailleur est celui du bien ; l'agent qui a créé un bien d'agence n'est pas prévenu à ce titre.

## Delta à produire

- [x] L'événement, son écouteur et les deux émissions.
- [x] Le reçu à l'état `refunded`, sa ligne « Remboursé » et sa mention.
- [x] Le bouton du reçu sur la réservation et dans l'historique du client.

## Critères d'acceptation

- [x] AC1 — Fournisseur ou agence, total ou partiel : un avis au client et un au bailleur, à la somme rendue, un seul après rejeu.
- [x] AC2 — Deux partiels : deux avis, chacun à sa somme.
- [x] AC3 — Reçu : « Acquittée » et « Remboursé : somme » pour un partiel, « Remboursée » si tout est rendu.

## Hors périmètre

- Le remboursement d'un encaissement en double (TCK-3742) : il ne touche pas `refund_amount`, et n'envoie pas cet avis.

## Notes d'implémentation

- Ablations : voir la ligne `Mesure` de P320.03.
