---
id: TCK-3803
title: "Rôles de l'agence : choisir un autre rôle quand le rôle ouvert est modifié demande d'abord"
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

Un administrateur qui règle les capacités d'un rôle ne les perd plus d'un clic à côté.

## Contexte

Réf : **P331.06** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). L'éditeur est monté avec `key={selected.id}` : un clic dans la liste jetait le nom et les capacités touchés.

## Décision du porteur (déléguée)

> dans la console des rôles de l'agence, choisir un autre rôle dans la liste quand le rôle ouvert est modifié ouvre le dialogue existant `DialogueDeSortie` (TCK-2670), avec ses textes : « Rester » garde le rôle et la saisie, « Abandonner les modifications » ouvre l'autre rôle ; sans modification, aucun dialogue ; fermer ou recharger la page prévient aussi (`useAvertissementDepart`) ; ni les capacités, ni leur enregistrement, ni l'API ne changent ; aucun texte neuf ; tests : nom changé puis clic sur un autre rôle → le dialogue s'ouvre et le premier reste choisi ; de même avec une seule capacité décochée ; « Abandonner » → l'autre rôle s'ouvre ; rien de modifié → passage direct ; reste : la création et la duplication d'un rôle, qui ouvrent le rôle neuf et perdent aussi la saisie

## Delta attendu

- [x] `hooks/useDemanderAvant.ts` : un geste attend la réponse de `DialogueDeSortie` quand une saisie est modifiée ; la fermeture de la page prévient aussi.
- [x] `AgencyRoleEditor` dit à la console combien de champs sont modifiés ; la console demande avant de changer de rôle.

## Critères d'acceptation

- [x] Nom changé, ou une seule capacité décochée, puis clic sur un autre rôle : « Quitter sans enregistrer ? » ; « Rester » garde le rôle et la saisie.
- [x] « Abandonner les modifications » ouvre l'autre rôle.
- [x] Rien de modifié, ou clic sur le rôle déjà ouvert : aucun dialogue.
- [x] Fermer ou recharger la page prévient tant que le rôle est modifié.

## Reste à faire

la création et la duplication d'un rôle, qui ouvrent le rôle neuf et perdent aussi la saisie

## Hors périmètre

- Aucun texte neuf, aucune écriture changée.

## Notes d'implémentation

- Ablations : demander aussi pour le rôle déjà ouvert, 1 rouge ; sans l'avertissement de fermeture, 1 rouge ; geste jamais retenu, 2 rouges.
