---
id: TCK-3137
title: "État des lieux au téléphone : changer de pièce remonte la page"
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

L'agent qui valide une pièce au téléphone commence la suivante par son premier élément.

## Contexte

Réf : **P259.03** du fichier de pistes.

Le parcours demande déjà la remontée à chaque changement de pièce, mais au `<main>`. Depuis l'ADR-0134, sous `md`,
c'est le document qui défile : la demande est sans effet.

## Contraintes strictes (métier)

- Au bureau, le `<main>` défile toujours : il remonte comme aujourd'hui.
- La remontée est immédiate, sans animation.

## Delta à produire

- [x] Une aide partagée qui remonte ce qui défile, document ou `<main>`, et son emploi par le parcours de terrain.
- [x] Test au téléphone, par « Pièce suivante » et par la flèche « Pièce précédente ».

## Critères d'acceptation

- [x] AC1 — Au téléphone, page défilée, « Pièce suivante » ouvre la pièce avec le document en haut.
- [x] AC2 — La flèche « Pièce précédente » fait de même.
- [x] AC3 — Le `<main>` est remonté aussi, pour le bureau.

## Hors périmètre

- La place de l'en-tête de la pièce (TCK-3139) et la réserve sous la barre d'action (TCK-3141).

## Notes d'implémentation

- L'aide remonte toujours le document ET le `<main>` : lire lequel défile aurait demandé à l'appelant la route et la
  largeur, et celui des deux qui ne défile pas est déjà en haut.
- Ablation : sans la remontée du document, le test rend `[305, 0]` ; sans celle du `<main>`, `[0, 305]`.
