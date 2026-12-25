---
id: TCK-3631
title: "Un plan d'abonnement changé par un collègue pendant que son panneau est ouvert n'est plus annoncé comme modifié, et l'ancien prix ne repart plus"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3579]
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

L'opérateur qui corrige un plan n'enregistre que ce qu'il a changé, même si un collègue en a changé le prix entre-temps.

## Contexte

Réf : **P303.03** du fichier de pistes. Le panneau copiait le plan à l'ouverture, puis comparait cette copie au plan relu : le prix changé ailleurs passait pour une saisie, et l'ancien repartait avec l'enregistrement suivant. TCK-3046 veut un `PATCH` de « ce qui change seul ».

## Décision du porteur

> validé — plan d'abonnement : un champ non touché suit la version relue, un champ touché garde la saisie avec la ligne « Reprendre cette valeur » de P303.09, et seules les clés modifiées partent ; tests : plan relu avec un autre prix, sans saisie → aucun « modifié » et « Enregistrer… » inactif ; nom seul changé → ni prix ni autre clé dans le corps

## Delta à produire

- [x] Le panneau d'un plan prend la brique de TCK-3579, et entre dans son test commun.

## Critères d'acceptation

- [x] AC1 — Plan relu avec un autre prix, sans saisie : le champ suit, aucun « modifié », « Enregistrer… » inactif.
- [x] AC2 — Nom seul changé : le `PATCH` ne porte que le nom.
- [x] AC3 — Prix touché et changé ailleurs : la saisie reste, la ligne dit le nouveau prix, « Reprendre cette valeur » le reprend.
- [x] AC4 — Une valeur retapée à l'identique (« 50 000 ») n'est pas une saisie.

## Hors périmètre

- La création d'un plan, qui ne part d'aucune lecture.

## Notes d'implémentation

- L'essai est un seul champ du brouillon pour ses deux contrôles : séparés, « sans essai » aurait caché une durée changée ailleurs. Les trois quotas suivent chacun pour leur compte.
- « Était 3 % » se tait quand la ligne de relecture est là : elle dirait deux fois la même valeur.
- Ablations : ancien panneau remis, 4 tests rouges ; comparaison des saisies par leur texte, AC4 rouge.
