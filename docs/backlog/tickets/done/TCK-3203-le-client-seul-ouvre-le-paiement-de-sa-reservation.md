---
id: TCK-3203
title: "Seul le client de la réservation ouvre le paiement en ligne"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: [TCK-3205]
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#6-bookingpayment"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, web, reservations, paiement, autorisation, pistes]
---

## Objectif utilisateur

Le client paie en ligne ; l'agence et le bailleur, qui n'ont pas à payer à sa place, enregistrent ce qu'ils reçoivent.

## Contexte

Réf : **P257.08** du fichier de pistes.

« Payer en ligne » s'affichait sur tout paiement `pending`, et l'API l'ouvrait par `BookingPaymentPolicy::update`.

## Décision du porteur

> seul le client de la réservation ouvre le paiement en ligne : le bouton lit `abilities.pay`, et l'API refuse par la même règle le personnel et le bailleur, qui gardent l'enregistrement des paiements reçus ; test : les quatre rôles, aptitude égale au verdict du geste

## Contraintes strictes (métier)

- L'aptitude servie égale le verdict de `POST /api/booking-payments/{id}/initiate`.
- Vérifier un paiement reste sous `update` ; le paiement d'une échéance de bail ne change pas.

## Delta à produire

- [x] `BookingPaymentPolicy::pay` (le client payeur seul), jugé par `initiate` et `providers`.
- [x] `booking_payments[].abilities.pay` sur la fiche.
- [x] La fiche lit cette aptitude, et ne lit les fournisseurs que sous elle.
- [x] `QuiOuvreLePaiementEnLigneTest`, `BookingDetail.payer-en-ligne.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Client : aptitude vraie, 200. Agent, administrateur, bailleur : fausse, 403, aucun paiement ouvert.
- [x] AC2 — Aptitude égale au verdict sur quatre statuts de réservation et tous les statuts de paiement.
- [x] AC3 — Le personnel et le bailleur enregistrent toujours un paiement reçu.

## Hypothèses

- **L'aptitude est celle de la ligne**, pas l'`abilities.pay` de la réservation : celle-ci dit ce qui reste dû sur le séjour, et
  ignore une caution attendue. Le bouton aurait disparu d'une caution que l'API accepte encore.

## Notes d'implémentation

- Le personnel qui est aussi le client de la réservation ne paie pas en ligne : la règle existante (`estLePayeurClient`).
- Une ligne en échec reste payable pour l'API ; la fiche n'y met pas de bouton, comme avant : « Payer l'acompte » la reprend.
- Ablations : policy ramenée à `update`, 1 rouge ; contrôleur ramené à `update`, 2 rouges ; bouton sur le statut seul, 2 rouges.
- `PaymentGatewayInitiateTest` et `PaymentWebhookEndpointTest` ouvraient l'acompte par le bailleur ou l'admin : c'est le client.
