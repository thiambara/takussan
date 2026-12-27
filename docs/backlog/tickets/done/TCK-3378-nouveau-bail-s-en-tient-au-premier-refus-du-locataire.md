---
id: TCK-3378
title: "« Nouveau bail » garde le formulaire quand le locataire refusé se relit"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, baux, resilience, saisie, pistes]
---

## Objectif utilisateur

L'agent qui remplit un bail ouvert avec un locataire illisible garde sa saisie en revenant sur l'onglet.

## Contexte

Réf : **P284.10**. Un `?customer=` en 403 ou 404 est abandonné et le formulaire se monte (TCK-2643), mais la lecture reste
sans donnée : chaque relecture repassait par le squelette et démontait le formulaire.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Un refus ou une absence abandonne le locataire demandé (TCK-2643) ; une panne propose de réessayer (TCK-3285).

## Delta à produire

- [x] Le premier refus vaut pour ce `?customer=` tant que l'écran reste monté, quoi que rendent les relectures.

## Critères d'acceptation

- [x] AC1 — Client en 403 ou 404 : après des relectures en refus, en 503 puis en 200, le même champ garde son texte.
- [x] AC2 — Un autre `?customer=` se lit à son tour.

## Hors périmètre

- La relecture part toujours à chaque retour sur l'onglet : elle ne touche plus l'écran.

## Notes d'implémentation

- Un locataire redevenu lisible n'est pas présélectionné : les valeurs initiales du formulaire ne se rejouent pas. La
  recherche du formulaire le propose.
- Le refus est retenu avec son identifiant, pas en booléen. Ablation : verdict non retenu, 2 rouges (AC1) ; retenu sans
  l'identifiant, 1 rouge (AC2).
