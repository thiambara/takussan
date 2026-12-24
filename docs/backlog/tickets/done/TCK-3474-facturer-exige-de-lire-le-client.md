---
id: TCK-3474
title: "Facturer un client exige de lire sa fiche, son bail ou sa réservation"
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
    - "docs/features.md#15-transactions--paiements"
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#25-invoice-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, factures, crm, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

L'agent facture ses clients et les baux qu'il suit, sans qu'une facture lui livre les coordonnées d'un client que l'agence ne lui ouvre pas.

## Contexte

Réf : **P290.02** du fichier de pistes, `validé`. Critères accordés : V3 (coordonnées d'un client) et V2 (un geste admis jusqu'ici est refusé). Même cause que P290.01 (TCK-3472). ADR-0031, amendement du 2026-12-24, point 1, déjà écrit par la session.

## Décision du porteur

> facturer un client exige `view` sur sa fiche, ou une facture rattachée à un bail ou à une réservation de ce client que l'émetteur lit ; tests : fiche d'un collègue → refus et aucune ligne, sa fiche → 201, bail lisible de ce client → 201, bail d'un autre client → refus ; spec : ADR-0031, écrite ou amendée par la session

## Contrat de données

- `POST /api/invoices` : 403 quand l'émetteur ne lit ni la fiche du client, ni le bail ou la réservation cités de ce client. Aucun champ ne change.

## Delta à produire

- [x] `InvoiceService::create` exige cette lecture, en plus de l'agence du client.
- [x] Tests : `InvoiceUnreadableCustomerTest`.

## Critères d'acceptation

- [x] AC1 — Fiche d'un collègue, agent sans `crm.view_all` : 403, aucune facture.
- [x] AC2 — Sa propre fiche : 201.
- [x] AC3 — Bail ou réservation de ce client, lisible : 201.
- [x] AC4 — Bail ou réservation d'un autre client, bail illisible, objet ou type inconnu : 403, aucune facture.

## Hors périmètre

- Les factures déjà créées pour un client illisible : leur émetteur les lit encore.

## Notes d'implémentation

- Le client illisible reçoit 403 avant tout contrôle de l'objet cité : les 404 et 422 de `resolveInvoiceableTarget` ne lui disent pas si l'objet existe. Qui lit la fiche garde ces codes.
- Ablation : règle retirée, 2 rouges ; exception de l'objet retirée, 1 ; comparaison du client de l'objet retirée, 1 ; lecture de l'objet retirée, 1.
