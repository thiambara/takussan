---
id: TCK-3798
title: "Le carnet des bailleurs dit la devise de ses montants"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [back, front, bailleurs, devises, pistes]
---

## Objectif utilisateur

Une agence en euros lit en euros ce qu'elle doit à ses bailleurs, et ne peut plus additionner deux monnaies.

## Contexte

Réf : **P328.03** du fichier de pistes. Suite de TCK-3234 : la ligne et `meta.summary` de `GET /api/owners` servaient les montants et `other_currencies`, sans dire la devise du premier montant ; l'écran passait `null`, qui se lit « F ».

## Delta à produire

- [x] `GET /api/owners` : `currency` sur chaque ligne et dans `meta.summary`, celle de l'agence du carnet.
- [x] Écran : la tête, la carte du téléphone et la rangée du tableau passent cette devise.
- [x] Tests : une agence en euros, des deux côtés.

## Critères d'acceptation

- [x] AC1 — « 1 800,00 € + 45 000 F », la devise de l'agence d'abord, aux trois endroits.
- [x] AC2 — `currency` est `null` avec les montants pour qui ne lit pas le relevé.
- [x] AC3 — Aucune requête par ligne.

## Hors périmètre

- Aucun calcul ne change.
- Le plafond de travaux et le coût d'une intervention (P328.07).

## Notes d'implémentation

- Une seule devise par réponse : `visibleScope` ne lit jamais qu'une agence, celle du profil actif. Elle se lit donc une fois, dans le contrôleur.
- Le test qui fige la forme du résumé sans `payouts.create` gagne `currency: null`.
- Ablations de l'écran, une par endroit remis à `null` : 1 rouge chacune.
