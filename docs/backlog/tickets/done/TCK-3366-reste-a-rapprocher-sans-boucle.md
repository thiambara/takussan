---
id: TCK-3366
title: "« Reste à rapprocher » dit l'échec des relevés de banque au lieu de boucler"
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
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, rapprochement, erreurs, pistes]
---

## Objectif utilisateur

L'administrateur d'agence ouvre le rapprochement pendant une panne : il lit l'erreur et réessaie, au lieu d'un squelette sans fin.

## Contexte

Réf : **P284.01** du fichier de pistes. Même mécanisme que P269.01 (TCK-3265) : la page et son contenu lisent la même clé.
Une lecture des relevés en échec, relancée au montage du contenu, le démontait, et ainsi de suite.

## Delta à produire

- [x] Les relevés jamais lus : l'échec prend la place du contenu, avec sa reprise.

## Critères d'acceptation

- [x] AC1 — En 403 et en 503, au plus deux lectures des relevés, et l'échec affiché ; « Réessayer » sur une panne seulement.
- [x] AC2 — « Réessayer » rend la page.
- [x] AC3 — Une relecture en panne garde le reste à rapprocher à l'écran.

## Hors périmètre

- La branche d'erreur de l'aperçu du mois, qui remplace encore la page à une relecture en panne.

## Notes d'implémentation

- Sans le correctif : 3 rouges sur 4 (10 lectures des relevés au lieu de 2).
- Piège du test : la boucle sature l'ordonnanceur et ne rend pas la main. La doublure cède après 8 lectures, si bien
  qu'elle rougit sur son compte en moins d'une seconde.
