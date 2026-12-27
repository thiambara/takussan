---
id: TCK-3383
title: "« Oui, passer en Qualifié » n'écrit rien quand la fiche du client ne se relit pas"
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
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, crm, visites, resilience, pistes]
---

## Objectif utilisateur

L'agent qui répond « Oui » après une visite ne fait pas reculer un client qu'un collègue a déjà mené plus loin.

## Contexte

Réf : **P285.04**. Le geste relit la fiche avant d'écrire, pour n'écraser aucune étape au-delà de Prospect (vérification de
TCK-2581). `refetch()` se résout aussi en échec, avec l'ancienne donnée : le contrôle passait sur l'étape périmée.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Une étape avancée entre-temps n'est jamais écrasée, y compris quand on ne peut pas la relire.

## Delta à produire

- [x] Relecture en échec : aucun `PATCH`, et l'erreur se dit par le message déjà employé sur ce geste.
- [x] Test de l'étape écrit deux fois : la seconde branche, jamais atteinte, est retirée.

## Critères d'acceptation

- [x] AC1 — Client passé en négociation, relecture en 500 : aucun `PATCH`, l'erreur s'affiche, « Oui » reste offert.
- [x] AC2 — Même cas, relecture en 200 : aucun `PATCH`, la question se retire.
- [x] AC3 — Client resté Prospect : un `PATCH`, comme avant.

## Hors périmètre

- Envoyer l'étape de départ pour que l'API refuse un changement concurrent (l'autre option de la piste).

## Notes d'implémentation

- Sans le correctif, AC1 rougit sur le `PATCH` parti ; AC2 était déjà vert (témoin).
