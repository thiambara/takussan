---
id: TCK-3262
title: "Agrandir une page d'entrée au pincement ne fait plus remonter son bouton"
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
    - "docs/features.md#21-authentification--comptes"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Qui agrandit un écran de connexion ou d'invitation pour le lire garde le bouton à sa place.

## Contexte

Réf : **P270.07** du fichier de pistes.

La mesure de la fenêtre comptait comme clavier tout ce qui réduit la fenêtre visible, agrandissement au pincement
compris : le bouton collé en bas remontait sur le texte agrandi. L'en-tête de `fenetre.ts` disait aussi que le clavier
d'Android réduit la fenêtre de mise en page, ce qui n'est plus vrai de Chrome depuis la version 108.

## Delta à produire

- [x] Sans champ actif, une page agrandie (`visualViewport.scale`) n'a pas de clavier : `--clavier` et `cache` valent 0.
- [x] `fenetre.ts` : le comportement d'Android, corrigé.

## Critères d'acceptation

- [x] AC1 — Agrandi 1,6 fois sans champ actif, rien n'est compté comme clavier, ni par `--clavier`, ni par `useDecalageDuClavier`.
- [x] AC2 — Un champ actif sur une page agrandie garde la mesure de son clavier.

## Hors périmètre

- La mesure du clavier sur une page agrandie avec un champ actif, inchangée.

## Reste à faire

corriger la même phrase sur le clavier d'Android dans ADR-0133 § 2 (`docs/adr/` est fermé à l'implémenteur) : Chrome, depuis la version 108, ne réduit que la fenêtre visuelle

## Notes d'implémentation

- `BoutonCollant` lit `cache`, pas `--clavier` : le correctif porte sur `cache`, dont `--clavier` découle.
- Le seuil est à 1,01 et non à 1 : une échelle arrondie par le navigateur n'est pas un geste.
