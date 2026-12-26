---
id: TCK-3964
title: "Un brouillon repris dans un espace particulier perd ses frais d'agence, quelle que soit l'étape rouverte"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-633]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, publication, properties, pistes]
---

## Objectif utilisateur

Une personne qui reprend dans son espace particulier une annonce commencée dans une agence peut la publier.

## Contexte

Réf : **P344.04** du fichier de pistes. TCK-633 retire les frais d'agence d'un brouillon chez un indépendant, mais depuis la seule étape du prix. Rouvert à l'étape 5 ou 6, le brouillon les envoyait : l'API les refuse (`AgencyFeeIndividualTest`), et l'erreur tombait sur un champ que cet espace n'affiche pas.

## Delta à produire

- [x] L'assistant applique le retrait lui-même, à toute étape.

## Critères d'acceptation

- [x] AC1 — brouillon à l'étape 6 avec un mois de frais, espace sans frais d'agence : le corps envoyé n'en porte pas, le reste du brouillon est gardé.
- [x] AC2 — dans une agence, les mêmes frais partent.

## Reste à faire

un refus de l'API sur un champ d'une autre étape y ramène, ou se dit en tête

## Hors périmètre

- L'API ne change pas ; aucun montant n'est recalculé.

## Notes d'implémentation

- L'étape du prix garde son propre retrait : `StepPrix.test.tsx` l'éprouve seule, et la fiche d'édition s'en sert hors de l'assistant.
- Ablation : sans l'appel dans l'assistant → AC1 rouge (`agency_fee_months: 1`) ; AC2 est un témoin, vert dans les deux cas.
