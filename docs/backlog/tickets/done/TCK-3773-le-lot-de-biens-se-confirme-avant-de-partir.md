---
id: TCK-3773
title: "« Archiver » et « Dépublier » un lot de biens se confirment"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [front, properties, pistes]
---

## Objectif utilisateur

L'agent qui sélectionne plusieurs biens ne les retire plus du site d'un clic malheureux.

## Contexte

Réf : **P327.03** du fichier de pistes. À l'unité, les deux gestes se confirment depuis TCK-2639 ; le lot, qui retire plus de biens, partait au clic. Critère accordé : V7.

## Décision du porteur (déléguée)

> « Archiver » et « Dépublier » de la barre de lot ouvrent le même dialogue de confirmation que le geste à l'unité, et rien ne part avant la confirmation ; titres « Archiver ces biens ? » et « Dépublier ces biens ? », corps au nombre de biens sélectionnés : « {n} biens seront archivés et ne seront plus visibles sur le site. » et « {n} biens ne seront plus visibles sur le site. », accordés au singulier ; boutons et bilan existants, « Annuler » garde la sélection ; textes en `fr` et `en`, texte français en `wo` ; « Changer l'agent » ne change pas ; l'API ne change pas ; tests : clic sur « Archiver » ou « Dépublier » → aucune requête, confirmer → une seule, annuler → aucune et sélection intacte ; reste : dire dans ce dialogue les biens qui portent un bail, un séjour ou une visite à venir, à décider avec P327.02 et P327.04

## Reste à faire

- dire dans ce dialogue les biens qui portent un bail, un séjour ou une visite à venir, à décider avec P327.02 et P327.04

## Hypothèses (mode sans humain)

- Pour un seul bien sélectionné, titre et corps s'accordent au singulier : « Archiver ce bien ? », « 1 bien sera archivé et ne sera plus visible sur le site. ».
- Un échec du lot entier se dit dans le dialogue, qui reste ouvert, comme à l'unité (P287.06) ; les refus bien par bien restent au bilan de la barre.

## Delta attendu

- [x] Front : un dialogue de confirmation dans la liste des biens, pour les deux gestes de lot.

## Critères d'acceptation

- [x] Clic sur « Archiver » ou « Dépublier » → aucune requête.
- [x] Confirmer → une seule requête.
- [x] Annuler → aucune requête, sélection intacte.

## Hors périmètre

- « Changer l'agent » part toujours au clic, par décision.

## Notes d'implémentation

- Le geste et le compte se figent à l'ouverture : la sélection vidée au succès ferait lire « 0 bien » pendant la fermeture.
- L'alerte de la barre ne naît plus que du changement d'agent : le test de contraste passe par lui.
