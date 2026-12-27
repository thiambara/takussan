---
id: TCK-4091
title: "La même règle pour tous les écrans : bien en ligne et motif d'un refus"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#15-transactions--paiements"
    - "docs/features.md#16-crm--relation-client"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-391--conditions-posées-par-lécran-seul"
tags: [api, front, reversements, reservations, biens, pistes]
---

## Objectif utilisateur

Un geste demande la même chose d'où qu'il parte, et l'API tient la règle que l'écran annonce.

## Contexte

Réf : **P391.01**, **P391.02**, **P391.03**, **P391.04** du fichier de pistes. Des écrans décidaient seuls qu'un bien était en ligne, et un refus ou une annulation dont un écran exigeait le motif partait sans lui par un autre.

## Décision du porteur (déléguée)

> Le motif d'annulation d'un reversement, laissé facultatif par TCK-2922 pour l'ancien bouton de la fiche, devient obligatoire : le bouton le demande désormais.
>
> Le motif d'une clôture groupée vient du statut choisi pour le bien, sans question de plus ; l'écran l'affiche avant l'envoi.
>
> L'annulation d'une réservation garde son motif facultatif côté API : la spec ne l'exige que d'un refus.

## Contraintes strictes (métier)

- ADR-0097 : « en ligne » est ce que l'API dit, jamais recalculé par l'écran.
- ADR-0110 § 7 : le motif codé et la précision partent au client.

## Delta à produire

- [x] `GET /api/customers/{id}/matching-properties` rend `is_online`.
- [x] `POST /api/payouts/{id}/cancel` exige `reason`.
- [x] `POST /api/bookings/{id}/reject` exige `reason_code`, ou à défaut `reason` ou `message`.
- [x] Fiche d'un bien, écran « en ligne », biens correspondants du client et de la visite : lus sur `is_online`.
- [x] Fiche d'un reversement : « Annuler » demande le motif.
- [x] Clôture des demandes d'un bien et des visites avant signature : motif transmis et affiché ; abandon d'un brouillon de bail : motif demandé si la candidature est fermée aussi.

## Critères d'acceptation

- [x] AC1 — Bien public et disponible mais hors ligne : ni page publique, ni « Booster », ni envoi à un prospect ; bien réservé en ligne : les deux premiers.
- [x] AC2 — Annuler un reversement sans motif : 422, et rien n'est annulé.
- [x] AC3 — Refuser une réservation sans motif : 422, et elle reste en attente.
- [x] AC4 — Bien passé en « Vendu », candidature cochée : le refus part avec « Bien déjà vendu ».

## Hors périmètre

- L'annulation d'une réservation ou d'une visite reste possible sans motif pour l'API ; tous les écrans en envoient un.
