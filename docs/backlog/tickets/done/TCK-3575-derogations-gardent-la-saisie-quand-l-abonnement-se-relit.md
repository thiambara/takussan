---
id: TCK-3575
title: "Les dérogations d'un abonnement en cours de saisie ne repartent plus de zéro quand l'abonnement est renouvelé entre-temps"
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
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, super-admin, abonnements, saisie, pistes]
---

## Objectif utilisateur

L'opérateur qui saisit une dérogation confirme bien ce qu'il a tapé, même si une tâche planifiée écrit l'abonnement pendant ce temps.

## Contexte

Réf : **P303.08** du fichier de pistes. Le formulaire était monté sous une clé qui contenait `updated_at`. Règle écrite : TCK-3160 (la saisie reste quand l'écran se relit) ; même forme que TCK-3368 (P284.02), réglée par une clé tirée du contenu.

## Delta à produire

- [x] Le formulaire ne repart de zéro que si l'abonnement ou l'une de ses quatre dérogations change.

## Critères d'acceptation

- [x] AC1 — État et date changés, dérogations identiques : la saisie reste.
- [x] AC2 — Commission ou quota changé par un autre : le formulaire repart de la relecture.

## Hors périmètre

- Prévenir la personne quand le formulaire repart de zéro (P303.09).
- Le corps envoyé : les quatre dérogations partent toujours ensemble (TCK-2222).

## Notes d'implémentation

- Sans le correctif : AC1 rouge. Clé réduite au seul identifiant : les deux cas d'AC2 rouges.
