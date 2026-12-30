---
id: TCK-3806
title: "Retirer trois clés que l'API n'émet pas et que personne ne lit"
status: done
phase: P3
family: technique
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#11-review"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [front, types, pistes]
---

## Objectif utilisateur

Un type du front ne promet plus une donnée que l'API n'envoie jamais.

## Contexte

Réf : **P328.09** du fichier de pistes. Trois clés déclarées, sans émetteur ni lecteur ; une fixture qui les pose ferait croire qu'elles existent (P302.04).

## Delta à produire

- [x] `PropertyReview` : `replied_by_id` retirée.
- [x] `SuperAdminPendingInvitation` : `metadata` retirée, et des deux fixtures d'`operateurs.test.tsx`.
- [x] `OwnerPropertyEntry` : `thumbnail_url` retirée ; l'écran lit `main_photo_url`.

## Critères d'acceptation

- [x] AC1 — `tsc --noEmit` passe sans ces clés : aucun lecteur.
- [x] AC2 — Aucun écran ne change.

## Hors périmètre

- `results_count` d'une recherche enregistrée, `location` et `agency.slug` d'un bien de la console : la mesure du 2026-12-25 montre que l'API les émet.

## Notes d'implémentation

- Pas de test neuf : le retrait d'une déclaration ne change aucun comportement, et c'est `tsc` qui prouve l'absence de lecteur.
