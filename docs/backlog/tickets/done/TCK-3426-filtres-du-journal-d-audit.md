---
id: TCK-3426
title: "Journal d'audit : les filtres ne collent plus sur un écran étroit ou bas"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3424]
blocks: []
spec_refs:
  features:
    - "docs/features.md#26-audit--traçabilité"
  adr:
    - "docs/adr/0134-au-telephone-la-page-de-app-defile-et-ses-barres-s-effacent.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, agence, audit, responsive, pistes, adr-0134]
---

## Objectif utilisateur

Sur son téléphone, un administrateur d'agence lit les lignes du journal, pas seulement ses filtres.

## Contexte

Réf : **P288.08** du fichier de pistes. Le bloc de filtres collait à toute taille ; le mesureur a relevé 522 px sur 844 au téléphone debout, 226 sur 390 couché.

## Décision du porteur (déléguée)

> le bloc de filtres du journal d'audit ne colle en haut qu'à partir de `md` et d'une hauteur d'écran de plus de 30 rem ; en dessous de l'un ou l'autre seuil, il défile avec la page ; aucun filtre, texte ni export ne change ; reste : replier les filtres dans une feuille au téléphone

## Contraintes strictes

- Aucun filtre, texte ni export ne change.

## Delta à produire

- [x] Le bloc ne colle que dès `md` et au-dessus de 30 rem de haut.

## Critères d'acceptation

- [x] AC1 — À 390 × 844 et 844 × 390, le bloc quitte l'écran au défilement.
- [x] AC2 — À 820 × 1180 et 1440 × 900, il reste collé en haut.

## Reste à faire

replier les filtres dans une feuille au téléphone

## Hors périmètre

- Les autres listes de l'application.

## Notes d'implémentation

- Le bloc garde `top-(--haut-colle)`, sans effet quand il ne colle pas.
- Ablation : le collant sans condition, puis sans la borne de hauteur, puis sans celle de largeur, rouge à chaque fois.
