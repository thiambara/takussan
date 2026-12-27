---
id: TCK-3888
title: "Un garant ajouté sans revenu n'a pas un revenu de 0"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#27-guarantor-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, leases, pistes]
---

## Objectif utilisateur

La fiche du bail ne présente comme connu que le revenu qu'on a donné.

## Contexte

Réf : **P332.03** du fichier de pistes. L'ajout d'un garant montait le revenu à 0 et l'envoyait ; l'API le stockait, et la modification disait ensuite « Un revenu est enregistré ».

## Delta à produire

- [x] L'ajout monte le revenu à vide et lit ce vide comme absent, par le schéma que la modification employait déjà.

## Critères d'acceptation

- [x] AC1 — Revenu laissé vide, ou tapé puis effacé : la clé ne part pas.
- [x] AC2 — Un 0 saisi part en 0.
- [x] AC3 — La modification ne change pas.

## Reste à faire

les revenus à 0 déjà stockés, et les champs que la feuille des garants d'une réservation ne demande pas

## Hors périmètre

- L'API, qui accepte déjà un revenu absent (TCK-954).

## Notes d'implémentation

- Tapé puis effacé, le revenu était refusé à l'ajout : le schéma y attendait un nombre.
