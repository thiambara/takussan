---
id: TCK-3797
title: "Factures d'intervention : le motif de rejet reste à sa facture"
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
    - "docs/features.md#18-maintenance--interventions"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Un prestataire lit sur sa facture rejetée le motif écrit pour elle, jamais celui d'une autre.

## Contexte

Réf : **P331.02** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). Un seul état `reason` servait à toutes les lignes du tableau.

## Delta attendu

- [x] `ServiceProviderBillsTable` : le motif est rangé par facture, comme la case « Refacturer ».

## Critères d'acceptation

- [x] Motif tapé sous une facture, puis « Rejeter » sur une autre, avec ou sans « Annuler » : le champ est vide et « Confirmer le rejet » inactif.
- [x] Revenir à la première retrouve son motif.

## Hors périmètre

- Un avertissement de fermeture de la page.

## Notes d'implémentation

- Rien de particulier : le test est rouge sans le correctif (2 cas), vert avec.
