---
id: TCK-3139
title: "Au téléphone, ce qui colle en haut va au bord quand la coque n'a pas d'en-tête"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  adr:
    - "docs/adr/0134-au-telephone-la-page-de-app-defile-et-ses-barres-s-effacent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-259--espace-au-téléphone-de-app"
tags: [front, mobile, etat-des-lieux, pistes, adr-0134]
---

## Objectif utilisateur

Dans une pièce, l'en-tête tient le haut de l'écran, et rien ne défile au-dessus de lui.

## Contexte

Réf : **P259.04** du fichier de pistes.

L'ADR-0134 § 2 définit `--haut-colle` comme la hauteur de l'en-tête visible. La feuille lui donne 56 px sur toute route
en mode document, même quand la page déclare une conversation et que la coque ne rend aucun en-tête : c'est le cas du
parcours de terrain.

## Contraintes strictes (métier)

- Une page qui a l'en-tête de la coque ne change pas ; barres effacées, `--haut-colle` reste à 0.

## Delta à produire

- [x] `--haut-colle` ne prend la hauteur de l'en-tête que si la coque en rend un.
- [x] Garde dans `CoqueHauteur.test.tsx`, sur la coque montée avec et sans en-tête.

## Critères d'acceptation

- [x] AC1 — Sans en-tête de coque, `--haut-colle` vaut 0 et l'en-tête de la pièce colle à 0.
- [x] AC2 — Avec l'en-tête de coque, `--haut-colle` vaut 3,5 rem et `scroll-padding-top` le suit.

## Hors périmètre

- La hauteur de l'en-tête de la pièce lui-même dans le défilement vers un champ.

## Notes d'implémentation

- Le test joue le sélecteur lu dans `globals.css` sur la coque montée : écrire « 3.5rem » ailleurs ou lire la route
  au lieu de l'en-tête le ferait rougir.
- Relevé dans Chrome sans fenêtre (banc temporaire, CSS du dépôt compilé, 390 × 844 et 360 × 740) : l'en-tête de la
  pièce passe de 56 à 0 px ; avec l'en-tête de la coque, il reste à 56.
- Ablation : l'ancienne règle remise, le cas « sans en-tête » rougit seul.
