---
id: TCK-4019
title: "Saisir un encaissement : la date de l’acompte, une référence déjà vue, et qui l’a saisi"
status: done
phase: P1
family: full
estimate: S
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
tags: [api, front, paiements, réservations, pistes]
---

## Objectif utilisateur

L'agence sait ce qu'elle enregistre : le jour reçu, une référence qui a déjà servi, et la personne qui a saisi.

## Contexte

Réf : **P349.08** du fichier de pistes. La feuille de l'acompte ne montrait pas sa date, une même référence réglait deux échéances sans un mot, et `mark-paid` laissait `collector_id` vide.

## Décision du porteur

> trois points : 1) la feuille de l'acompte montre une date, celle du jour par défaut, au plus tard le jour même, par les règles de `date-d-encaissement.ts` ; 2) une référence de paiement déjà utilisée dans la même agence est signalée avant l'envoi, sans bloquer ; 3) `mark-paid` sur un loyer écrit `collector_id`, la personne qui l'a saisi, sans toucher aux lignes déjà payées ; tests : acompte daté du mois passé → compté dans ce mois ; « VIR-1 » sur deux échéances → signalée, les deux acceptées ; même référence dans une autre agence → rien n'est signalé ; loyer réglé → `collector_id` de l'auteur ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- L'avertissement ne bloque jamais : un virement peut couvrir deux loyers.
- La comparaison reste dans l'agence du bail ou de la réservation, et la lecture a les droits de l'encaissement.
- Les lignes déjà payées ne changent pas.

## Delta à produire

- [x] `BookingPaymentDialog` : champ « Date effective », au jour même par défaut et au plus tard (`date-d-encaissement.ts`).
- [x] `GET /api/leases/{lease}/payment-reference` et `GET /api/bookings/{booking}/payment-reference` rendent `already_used` ; `ReferenceDejaUtilisee` le dit sous le champ des deux dialogues.
- [x] `LeasePaymentService::markPaid` écrit `collector_id`.

## Critères d'acceptation

- [x] AC1 — Acompte daté du mois passé → au relevé de ce mois.
- [x] AC2 — « VIR-1 » sur deux échéances → signalée, les deux acceptées.
- [x] AC3 — Même référence dans une autre agence → rien n'est signalé ; la lecture d'un bail d'une autre agence → 403.
- [x] AC4 — Loyer réglé → `collector_id` de l'auteur.

## Hors périmètre

- La carte du fil n'a pas de champ de référence : rien à y signaler.

## Notes d'implémentation

- Une ligne annulée ne compte pas : la même référence se ressaisit après une annulation (P349.01).
- Hypothèse : la comparaison est exacte, casse comprise, pour rester servie par l'index de `transaction_id`.
- Ablation : sans la ligne de `markPaid` → 1 rouge à l'API ; feuille de l'acompte sans `max`, sans date envoyée et sans avertissement → 3 rouges sur 4 au front.
