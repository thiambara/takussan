---
id: TCK-3375
title: "Un prestataire qui a refusé l'intervention passe après les autres, et la carte le dit"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3367]
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [interventions, prestataires, back, front, pistes]
---

## Objectif utilisateur

L'agence qui cherche un remplaçant voit d'abord ceux qui n'ont pas déjà refusé cette intervention.

## Contexte

Réf : **P281.08** du fichier de pistes, `validé`. Critère accordé : V7 (rang et mention neufs sur la carte de suggestion).

## Décision du porteur

> la suggestion rend la date du dernier refus de CETTE demande par ce prestataire, lue au journal d'activité (`maintenance.declined`) ; il passe après tous ceux qui ne l'ont pas refusée, l'ordre écrit restant inchangé à l'intérieur de chaque groupe ; la carte ajoute « A refusé le <date> » à la ligne qui dit déjà les créneaux dépassés ; il reste au choix et réassignable ; le motif reste dans l'historique ; un refus sur une autre demande ne compte pas ; tests : après un refus, un autre prestataire du métier passe devant ; seul du carnet, il reste proposé avec sa mention ; `docs/features.md` aligné en session après livraison

## Reste à faire

`docs/features.md` (§ 1.8, ordre des suggestions), à aligner en session après livraison.

## Contrat de données

- `GET /api/maintenance-requests/{id}/suggested-providers` : chaque ligne porte `declined_at` (instant, ou `null`).

## Contraintes strictes (métier)

- Le motif du refus n'est pas servi par cette route.
- Le rang se juge avant la coupe à trois.

## Delta à produire

- [x] `SuggestedProvidersController` : dernier refus par compte, rang, `declined_at`.
- [x] Front : « A refusé le {date} » sur la ligne des créneaux dépassés, en `fr` et `en` ; `wo` porte le français.

## Critères d'acceptation

- [x] AC1 — Après un refus, un autre prestataire du métier passe devant, même hors zone et moins bien noté ; l'ordre de chaque groupe ne change pas.
- [x] AC2 — Seul du carnet, il reste proposé avec sa date, et se réassigne.
- [x] AC3 — Deux refus : la date est celle du dernier. Une autre demande ne dit rien.

## Hors périmètre

- Montrer le refus dans « Voir tout le carnet ».

## Notes d'implémentation

- La ligne de la carte était coupée à la largeur ; avec un refus, elle passe à la suivante, sinon la mention, dernière, disparaissait au téléphone.
- Ablations : rang retiré → 1 rouge sur 10 ; filtre sur la demande retiré → 1 rouge.
