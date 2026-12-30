---
id: TCK-3805
title: "Annonces de la plateforme : « Arrêter la diffusion » garde la correction tapée dans le tiroir"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Arrêter une annonce fausse pour la corriger ne fait plus retaper la correction.

## Contexte

Réf : **P331.07** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). L'arrêt réussi fermait le tiroir, saisie comprise.

## Décision du porteur (déléguée)

> après « Arrêter la diffusion », le tiroir reste ouvert avec la saisie si elle est modifiée, et se ferme comme aujourd'hui sinon ; resté ouvert, il montre l'état rendu par l'API (« Arrêtée »), sans la notice de diffusion ni « Arrêter la diffusion », et offre « Enregistrer » ; cet enregistrement part avec `is_active: false`, pour que la correction ne relance pas l'annonce ; « Relancer » reste dans la table ; un arrêt refusé garde le tiroir et la saisie, comme aujourd'hui ; aucun texte neuf, l'API ne change pas ; tests : corriger puis arrêter → la correction est là, l'état dit « Arrêtée » ; puis « Enregistrer » → le corps porte la correction et `is_active: false` ; arrêter sans rien modifier → le tiroir se ferme ; reste : Échap et la croix, qui ferment le tiroir et perdent la saisie

## Delta attendu

- [x] `ComposeurDAnnonce` : arrêtée avec une correction en cours, le tiroir reste ouvert et prend l'état que l'API rend ; rien de modifié, il se ferme.
- [x] L'enregistrement qui suit part avec `is_active: false`.
- [x] `deactivateAdminAnnouncement` : son type dit ce que l'API rend, une annonce avec son état.

## Critères d'acceptation

- [x] Corriger puis arrêter : la correction est là, l'état dit « Arrêtée », ni notice de diffusion ni « Arrêter la diffusion ».
- [x] Puis « Enregistrer les modifications » : le corps porte la correction et `is_active: false`, l'annonce reste arrêtée.
- [x] Arrêter sans rien modifier : le tiroir se ferme.

## Reste à faire

Échap et la croix, qui ferment le tiroir et perdent la saisie

## Hors périmètre

- Aucun texte neuf : le bouton est « Enregistrer les modifications », celui de toute annonce qui n'est pas en diffusion.

## Notes d'implémentation

- Ablations, chacune 1 rouge : `is_active` laissé à vrai ; tiroir jamais fermé ; focus non rendu.
- Le bouton d'arrêt disparaît : le focus va à « Enregistrer les modifications ».
