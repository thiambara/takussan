---
id: TCK-3737
title: "Un paiement authentifié tombé en échec protège son échéance de la pénalité et de la relance pendant sept jours"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#63-integrationwebhooklog-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-315--la-date-dun-paiement-en-ligne"
tags: [backend, payments, webhooks, late-fee, pistes]
---

## Objectif utilisateur

Un locataire qui a payé à temps ne reçoit ni pénalité ni relance parce que Takussan n'a pas su traiter la confirmation.

## Contexte

Réf : **P315.03** du fichier de pistes. TCK-3486 ne protégeait que le paiement refusé pour maintenance. La règle étendue est écrite dans l'ADR-0147 (amendement du 2026-12-25).

## Décision du porteur

> une échéance dont un `paid` authentifié est en échec, quel qu'en soit le motif, ne prend ni pénalité ni relance pendant les sept jours qui suivent sa réception ; une pénalité déjà posée ne se retire pas d'office ; tests : échec de traitement → ni pénalité ni relance à J+3, reprise à J+8 ; `paid` non authentifié → aucune protection ; spec : ADR-0147 point 3, amendée par la session

## Delta à produire

- [x] `PaiementsEnAttenteDeRejeu` retient aussi toute ligne `paid` authentifiée et `failed`, quel que soit son motif, sept jours après la première réception de l'événement.
- [x] Le refus pour maintenance garde sa protection jusqu'au rejeu (point 3 de l'ADR).
- [x] Tests : `LoyerPayeAvantLaPenaliteTest` ; le cas de TCK-3486 qui exigeait une pénalité sur une ligne `exception` est remplacé.

## Critères d'acceptation

- [x] Échec de traitement → ni pénalité ni relance à J+3 et J+7 ; les deux reprennent à J+8.
- [x] `paid` non authentifié → aucune protection.
- [x] Un nouvel essai en erreur ne prolonge pas les sept jours.
- [x] Une pénalité déjà posée reste due après la confirmation.

## Hors périmètre

- Le retrait d'une pénalité déjà posée.
- Une ligne `rejected` (422, montant insuffisant) ne protège pas : le paiement a été traité et refusé, il n'est pas en échec.

## Notes d'implémentation

- La relance reprend selon ses jalons (J+1 et J+7 après l'échéance, trois jours de rattrapage, TCK-739) : si leur fenêtre s'est fermée pendant les sept jours, aucune relance ne part ensuite. La pénalité, elle, reprend toujours.
- La première réception est celle de `PaymentDates::firstReceivedAt` (TCK-3735) : chaque nouvel essai ouvre une ligne de journal.
- Ablations, chacune rouge : tout motif, première réception, authentification, maintenance sans borne.
