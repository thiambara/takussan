---
id: TCK-3567
title: "Un réglage de la plateforme changé par un collègue n'est plus annoncé comme une modification de la personne, ni remis à son ancienne valeur"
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
tags: [front, super-admin, reglages, saisie, pistes]
---

## Objectif utilisateur

L'opérateur qui change un réglage de la plateforme n'enregistre que celui-là, même si un collègue en a changé un autre pendant que sa page était ouverte.

## Contexte

Réf : **P303.01** du fichier de pistes. Le brouillon copiait tous les réglages à l'ouverture, puis se comparait à la dernière lecture : un réglage changé ailleurs passait pour une saisie. Règle écrite : TCK-3075, « le front n'envoie que les clés modifiées ».

## Delta à produire

- [x] Les champs non touchés suivent chaque relecture ; un champ touché garde la saisie.

## Critères d'acceptation

- [x] AC1 — Pénalité passée de 5 à 7 par un autre, sans saisie : le champ montre 7, aucune barre.
- [x] AC2 — Durée changée avant la relecture : le `PATCH` ne porte que la durée.
- [x] AC3 — Le champ touché garde la saisie, comparée à la nouvelle valeur.
- [x] AC4 — Un champ remis à sa valeur de départ suit la relecture.

## Hors périmètre

- Dire à la personne qu'un champ qu'elle a touché a aussi changé ailleurs (P303.09).
- Le panneau des plans (P303.03), qui attend le porteur.

## Notes d'implémentation

- L'état ne garde que les champs touchés. Une saisie revenue à sa valeur de départ n'est retirée qu'à la relecture : la retirer à la frappe empêcherait de taper « 5.05 » (« 5.0 » vaut déjà 5).
- Sans le correctif : AC1, AC2 et AC4 rouges ; AC3 est un témoin, vert avant comme après. Sans le seul tri des saisies revenues à leur valeur : AC4 rouge.
