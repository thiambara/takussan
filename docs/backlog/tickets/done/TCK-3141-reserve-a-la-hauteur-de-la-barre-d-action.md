---
id: TCK-3141
title: "La page réserve la hauteur réelle de la barre d'action"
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
tags: [front, mobile, etat-des-lieux, baux, pistes, adr-0134]
---

## Objectif utilisateur

Au bout d'une page au téléphone, la dernière ligne se lit et le dernier champ se touche, quelle que soit la barre d'action.

## Contexte

Réf : **P259.05** du fichier de pistes.

L'ADR-0134 § 2 veut que le `<main>` réserve la hauteur de la barre d'action. Cette hauteur est écrite d'avance (69 px,
ou 73) ; le parcours d'un état des lieux, son récapitulatif et la dernière étape d'un bail ont une barre plus haute.
La barre de sélection, elle, publie déjà sa hauteur mesurée.

## Contraintes strictes (métier)

- La valeur écrite reste le repli, avant la première mesure.
- Une barre rendue hors de la coque ne publie rien : elle n'est pas le bas de l'écran.
- Une seule mesure pour les deux barres, la barre d'action et celle d'une sélection.

## Delta à produire

- [x] La barre d'action publie sa hauteur réelle dans `--barre-d-action-hauteur`, et la suit quand elle change.
- [x] Le mécanisme de la barre de sélection est repris, pas recopié.
- [x] Test : hauteur publiée, suivie, retirée au démontage, et rien hors de la coque.

## Critères d'acceptation

- [x] AC1 — Une barre de 109 px dans l'emplacement de la coque pose `--barre-d-action-hauteur: 109px`.
- [x] AC2 — Une ligne ajoutée à la barre, ou la zone sûre qui s'ajoute, met la valeur à jour.
- [x] AC3 — Barre démontée, la valeur est retirée ; hors de la coque, elle n'est jamais posée.

## Hors périmètre

- Le contenu et la hauteur des barres elles-mêmes.

## Notes d'implémentation

- `box: 'border-box'` n'est pas décoratif : quand la barre d'onglets se retire, la zone sûre s'ajoute au rembourrage
  de la barre, et la boîte de contenu, observée par défaut, ne change pas.
- `BarreDAction` ne prend plus de `ref` de l'appelant (aucun n'en passait) : la mesure s'en sert.
- Relevé dans Chrome sans fenêtre (banc temporaire, 390 × 844 et 360 × 740), page au bout sous une barre de 109 px :
  40 px du dernier champ passaient dessous ; il finit maintenant au ras de la barre. Barre de 69 px : rien ne change.
- Ablation : sans la publication, le test rend `''` au lieu de `109px`.
