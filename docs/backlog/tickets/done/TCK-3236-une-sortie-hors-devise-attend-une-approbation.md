---
id: TCK-3236
title: "Seuil d'approbation : une sortie dans une autre devise que celle de l'agence attend toujours"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [api, reversements, devises, pistes]
---

## Objectif utilisateur

Une agence qui a posé un seuil d'approbation en francs ne voit plus partir 3 000 € sans second regard.

## Contexte

Réf : **P268.05** du fichier de pistes. `PayoutApprovalRule` comparait un net au seuil sans lire sa devise, et son cumul de 27 jours sommait toutes les devises.

## Décision du porteur

validé — dès qu'une agence a posé un seuil, toute sortie d'argent dans une autre devise que la sienne demande une approbation, quel que soit son montant (caution et facture de prestataire comprises) ; le cumul des 27 jours ne compte que la devise de l'agence ; sans seuil, rien ne change ; tests : caution et facture en EUR sous un seuil en XOF → `awaiting_approval`, cumul en XOF inchangé ; spec : ADR-0039, amendée par la session

## Delta à produire

- [x] `requiresApproval()` et `PayoutService::initialStatus()` reçoivent la devise de la sortie ; hors de celle de l'agence, l'approbation est exigée dès qu'un seuil existe.
- [x] `unapprovedRecentNet()` ne somme que la devise de l'agence.

## Critères d'acceptation

- [x] AC1 — Caution rendue en EUR sous un seuil en XOF : `awaiting_approval`.
- [x] AC2 — Facture de prestataire en EUR sous un seuil en XOF : `awaiting_approval` ; en XOF sous le seuil : `pending`.
- [x] AC3 — Sans seuil, une caution en EUR naît `pending`, comme avant.
- [x] AC4 — Une sortie en EUR ne change pas le cumul en XOF.

## Hors périmètre

- Aucune conversion du seuil d'une devise à l'autre.

## Notes d'implémentation

- La devise est un paramètre obligatoire de la règle : un appelant neuf ne peut pas l'oublier.
- Avant correctif : 3 rouges sur les 4 tests neufs (le quatrième, « sans seuil », garde le comportement d'avant).
