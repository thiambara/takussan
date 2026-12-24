---
id: TCK-3480
title: "La quittance du collaborateur suit l'espace ouvert, l'avis de l'agence survit au bien supprimé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
    - "docs/models-spec.md#15-leasepayment-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, baux, visites, autorisation, pistes, adr-0031, adr-0138]
---

## Objectif utilisateur

L'agent lit une quittance là où il lit le bail, et peut encore donner son avis sur une visite dont le bien a été supprimé.

## Contexte

Réf : **P290.07** du fichier de pistes, `validé`. Critère accordé : V2 (une lecture admise jusqu'ici est refusée hors de l'espace de l'agence). ADR-0031, amendement du 2026-12-24, point 2, déjà écrit par la session ; ADR-0138, amendement du 2026-12-23 : supprimer un bien ne change pas qui agit sur ses visites.

## Décision du porteur

> la quittance lue par un collaborateur du bien exige l'espace ouvert, comme la fiche du bail ; l'avis « agent » lit le bien par `VisitesLisibles::bien()`, corbeille comprise ; tests : quittance sous l'espace B → 403, sous A → 200 ; bien à la corbeille → avis 200 ; spec : ADR-0031, écrite ou amendée par la session

## Contrat de données

- `GET /api/leases/{lease}/receipts/{payment}/pdf` : 403 au collaborateur du bien dont l'espace ouvert n'est pas celui de l'agence.
- `POST /api/property-visits/{visit}/feedback`, `role=agent` : 200 au personnel de l'agence et au bailleur du bien quand le bien est à la corbeille.

## Delta à produire

- [x] `DocumentPdfController::mayReadReceipts` : espace ouvert dans la branche du collaborateur.
- [x] `PropertyVisitController::feedback` : le bien par `VisitesLisibles::bien()`.
- [x] Tests : `ReceiptPdfTest`, `QuittanceDuBailleurAuSensDeViewTest`, `GestesSurUnBienEnCorbeilleTest`.

## Critères d'acceptation

- [x] AC1 — Collaborateur `agent` accepté, sans espace ouvert ou sous l'espace d'une autre agence : 403, comme la fiche du bail ; sous l'espace de l'agence : 200.
- [x] AC2 — Avis « agent », bien à la corbeille : 200 au personnel de l'agence et au bailleur, 403 à l'agent parti, comme avec le bien en place.

## Hors périmètre

- Le message de `visit.feedback_agent_only` : il ne sort plus dans ce cas.

## Notes d'implémentation

- La branche du collaborateur ne sert plus que pour un bail SANS agence sur un bien d'agence : ailleurs, la branche du personnel répond la première avec la même condition. `ReceiptPdfTest` joue ce cas, sans quoi retirer la branche resterait vert.
- `QuittanceDuBailleurAuSensDeViewTest` admettait une divergence entre la quittance et la fiche, celle de ce collaborateur : elle disparaît, et le test exige désormais une parité entière.
- Ablation : ancien prédicat de la quittance rendu, 2 rouges ; branche du collaborateur retirée, 1 ; bien relu par la relation, 1.
