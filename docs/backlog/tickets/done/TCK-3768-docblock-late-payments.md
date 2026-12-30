---
id: TCK-3768
title: "Le commentaire du motif « loyer en retard » dit d'où court sa grâce"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-324--bail-enregistré-ou-signé-après-son-début-vu-par-ce-qui-lit-ses-loyers-échus"
tags: [back, bail, documentation, pistes]
---


## Objectif utilisateur

Qui lit `LeaseAttention::latePayments()` sait que sa grâce n'est pas celle de la pénalité, et ne « corrige » pas l'écart.

## Contexte

Réf : **P324.10** du fichier de pistes. Depuis TCK-3621, le docblock disait « la règle de `LateFeeCalculator` », ce qui n'est plus vrai.

## Décision du porteur (déléguée)

> corriger le seul docblock de `LeaseAttention::latePayments()` : la grâce y court depuis l'échéance seule, à la différence de `LateFeeCalculator`, qui la compte depuis la plus tardive de l'échéance et du jour de la signature (TCK-3621), parce que ce motif signale un loyer à encaisser et ne pénalise pas ; aucun changement de comportement ; reste : la phrase du formulaire de bail qui dit combien de loyers seront déjà échus à la signature, après la décision sur P324.01

## Contrat de données

Aucun.

## Contraintes strictes (métier)

- Aucun changement de comportement.

## Delta à produire

- [x] Docblock de `LeaseAttention::latePayments()`.

## Critères d'acceptation

- [x] AC1 — Le docblock dit la grâce comptée depuis l'échéance seule, l'écart avec `LateFeeCalculator` et sa raison.

## Reste à faire

la phrase du formulaire de bail qui dit combien de loyers seront déjà échus à la signature, après la décision sur P324.01

## Notes d'implémentation

- Commentaire seul : ni test ni ablation possibles.
