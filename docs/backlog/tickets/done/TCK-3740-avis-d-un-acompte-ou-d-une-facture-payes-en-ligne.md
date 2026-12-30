---
id: TCK-3740
title: "Un acompte ou une facture payés en ligne préviennent le client et ceux qui les suivent"
status: done
phase: P1
family: bug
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
tags: [api, front, paiements, notifications, pistes]
---

## Objectif utilisateur

Le client sait que son paiement est arrivé, et l'agence apprend un acompte ou une facture réglés en ligne sans avoir à ouvrir la réservation.

## Contexte

Réf : **P320.01** du fichier de pistes. L'événement de règlement ne partait que pour une échéance de loyer.

**Décision du porteur** : validé — à la seule transition vers `paid` d'un paiement en ligne, un avis par cloche et e-mail, sans SMS ni WhatsApp ; pour un acompte ou un solde de réservation : le client et les personnes de `BookingStakeholders`, à défaut de personnel parmi elles les administrateurs actifs de l'agence ; pour une facture : le client et son émetteur, à défaut les administrateurs actifs ; aucun avis pour un encaissement saisi à la main ; « Acompte payé » dans la liste des séjours, depuis `amount_paid`, dans le même ticket ; tests : un par type de payable, avec les destinataires attendus et un seul envoi après rejeu du webhook ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Événements `BookingPaymentSettledOnline` et `InvoiceSettledOnline`, à la seule transition vers `paid` par la passerelle.
- Avis `booking_payment.received` et `invoice.paid_online` au client ; `booking_payment.received_staff` et `invoice.paid_online_staff` à ceux qui suivent (`SuiveursDuPaiement`).
- Cible de notification `invoice` → `/app/payments?invoice={id}`, qui ouvre la fiche de la facture.

## Contraintes strictes (métier)

- Cloche et e-mail seulement ; aucun avis pour un encaissement saisi à la main.
- L'émetteur d'une facture n'est retenu que s'il est encore du personnel joignable de l'agence.

## Delta à produire

- [x] Les deux événements, leurs écouteurs, les quatre avis.
- [x] La fiche d'une facture s'ouvre depuis l'adresse, chez le client, le personnel, le bailleur et l'administrateur.
- [x] « Acompte payé » dans la liste des séjours.

## Critères d'acceptation

- [x] AC1 — Acompte réglé par webhook, rejoué : un avis au client, un à l'agent et au bailleur.
- [x] AC2 — Aucun personnel parmi les personnes de la réservation : les administrateurs actifs sont prévenus.
- [x] AC3 — Facture réglée par webhook, rejouée : un avis au client, un à son émetteur, à défaut aux administrateurs actifs.
- [x] AC4 — Encaissement saisi à la main : aucun avis.
- [x] AC5 — « Acompte payé » seulement quand `amount_paid` couvre l'acompte demandé d'un séjour.

## Hors périmètre

- L'avis d'un encaissement saisi à la main.
- Un client sans compte : le paiement en ligne en exige un (`BookingPaymentPolicy::pay`, `InvoicePolicy::pay`).

## Notes d'implémentation

- Hypothèse : un acompte réglé en partie (`amount_paid` sous `deposit_amount`) ne porte pas « Acompte payé ».
- `/app/payments` redirige l'administrateur vers « Argent » : `adresseDeLArgent` y porte `invoice`, sinon l'avis perdait sa facture.
- Ablations : voir la ligne `Mesure` de P320.01.
