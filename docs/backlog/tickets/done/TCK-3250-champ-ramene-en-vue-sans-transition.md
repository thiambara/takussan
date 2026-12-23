---
id: TCK-3250
title: "Le champ qu'on remplit ne finit plus sous le pied d'un dialogue ou d'une feuille"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#122-recherche--découverte-publique"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Qui touche un champ dans un dialogue, une feuille ou un panneau au téléphone voit ce champ une fois le clavier ouvert.

## Contexte

Réf : **P270.01** du fichier de pistes.

`SuiviDeLaFenetre` ramène le champ en vue une fois par changement de la fenêtre visible. Les surfaces animaient leur
hauteur et leur place (`duration-*` seul, la propriété de transition valant `all`) : le champ était ramené dans
l'ancienne géométrie, puis la surface rétrécissait sur lui. ADR-0133 (§ 6, 7 et 11) écrit que le champ est ramené en vue.

## Delta à produire

- [x] `DialogContent`, `SheetContent`, `FeuilleDuBas`, `PanneauDroit` : aucune transition en saisie.
- [x] Garde : les quatre primitives, et toute surface qui se dessine elle-même et monte `SuiviDeLaFenetre`.

## Critères d'acceptation

- [x] AC1 — En saisie, clavier simulé de 336 px, à 390 × 844 et 360 × 740 : le champ focalisé finit au-dessus du pied ou du clavier.
- [x] AC2 — L'animation d'ouverture et de fermeture ne change pas.

## Hors périmètre

- Le tiroir des filtres, écrit à la main : P270.04.
- L'essai sur un vrai téléphone.

## Notes d'implémentation

- L'ouverture est une animation (`animate-in`), pas une transition : elle lit la même `duration-*`, et `transition-none` ne la touche pas.
- Banc temporaire, retiré : HTML rendu par les vrais composants, CSS du dépôt compilé, Chrome sans fenêtre en tactile, clavier simulé. Septième champ de `FeuilleDuBas` à 360 × 740 : 408 à 448 sans le réglage, 291 à 331 avec, pour un pied qui commence à 336.
- Ablation : sans le réglage, les cinq tests du fichier rougissent.
- `primitives-neuves-tck-2690` comparait les classes de `SheetContent` hors saisie en n'écartant que `max-md:saisie:` : il écarte maintenant tout variant `saisie:`.
