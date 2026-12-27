---
id: TCK-3133
title: "L'en-tête de la policy des factures d'intervention dit qui les lit vraiment"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#77-serviceproviderbill-"
  adr:
    - "docs/adr/0099-le-coffre-de-documents-la-liste-suit-la-lecture.md"
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, maintenance, autorisation, documentation, pistes]
---

## Objectif utilisateur

Qui relit la règle de lecture d'une facture d'intervention y trouve celle que l'API applique.

## Contexte

Réf : **P257.09** du fichier de pistes.

L'en-tête de `ServiceProviderBillPolicy` réservait la lecture aux détenteurs de `payouts.create`. L'API l'ouvre à tout le
personnel de l'agence, hors brouillon, et c'est la règle écrite (ADR-0099, amendement du 2026-11-15, point 4).

## Contraintes strictes (métier)

- Aucun droit ne change : ni la lecture, ni la validation, le rejet ou le paiement.

## Delta à produire

- [x] En-tête de `ServiceProviderBillPolicy` : la lecture d'un côté, les gestes sous `payouts.create` de l'autre.
- [x] `ServiceProviderBillTest` : un agent sans `payouts.create` lit la facture envoyée et n'y fait rien.

## Critères d'acceptation

- [x] AC1 — L'en-tête ne lie plus la lecture à `payouts.create`.
- [x] AC2 — Sans cette capacité : brouillon invisible (404), facture envoyée lisible (liste et fiche), trois gestes refusés (403).

## Hors périmètre

- Resserrer la lecture à la capacité : ce serait un changement de droit (V2), une autre piste.

## Notes d'implémentation

- Le test est vert avant comme après : seul le commentaire était faux. Il garde désormais la règle, que rien n'éprouvait
  pour un membre sans la capacité. Ablation : lecture soumise à `payouts.create` dans `visibleTo`, rouge.
