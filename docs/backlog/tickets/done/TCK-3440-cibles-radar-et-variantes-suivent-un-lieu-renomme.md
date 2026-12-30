---
id: TCK-3440
title: "Une cible du Radar et une variante de recherche suivent leur quartier ou leur ville, renommé ou fusionné"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-1052, TCK-1080, TCK-1169]
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#118-radartarget-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-292--réglages-gardés-en-base-face-à-une-entrée-de-configuration-ou-de-code-retirée-ou-renommée"
tags: [back, radar, recherche, referentiel, pistes]
---

## Objectif utilisateur

L'opérateur qui a posé une cible ou une variante sur un quartier la voit encore agir après que ce quartier, ou sa ville, a changé de nom.

## Contexte

Réf : **P292.01** du fichier de pistes. Les deux rangent le lieu par son nom du jour, et leurs lecteurs ne le comparaient qu'au nom courant. Reproduit : « Point E » renommé « Cité des Arts », la cible ne reconnaît plus l'annonce rattachée, et la variante « pointeu » ne désigne plus rien, alors que la console la montre active.

## Contraintes strictes (métier)

- Un ancien nom, renommé ou fusionné, désigne toujours le lieu (décisions du porteur, TCK-1052, TCK-1080, TCK-1169). Repris par un autre quartier, il désigne les deux.
- Ni les critères ni les variantes enregistrés ne sont réécrits.
- Côté Radar, les accents restent distincts (ADR-0062 § 1).

## Hypothèses (mode sans humain)

- Une annonce rattachée au référentiel est jugée par l'identifiant de son quartier ; son texte ne vaut que mot pour mot. Sinon, une cible posée sur « Cité des Arts » prendrait les annonces du nouveau « Point E ».
- Une saisie ne désigne qu'un lieu dans le lexique. Pour un nom repris, la variante rend le nom courant, que le filtre `location` lit comme les deux quartiers.

## Delta à produire

- [x] `RadarPlaceNames` : les villes et quartiers du référentiel sous toutes leurs écritures.
- [x] `RadarTargetMatcher` : carte et annonce comparées par lieu désigné, quartier et ville.
- [x] `DatabasePlaceLexicon::aliasEntries()` : la variante cherche son lieu par toutes ses écritures, ville comprise.
- [x] Tests dans `RadarTargetMatcherTest`, `DatabasePlaceLexiconTest` et `SuggestionIndexBuilderTest`.

## Critères d'acceptation

- [x] AC1 — Quartier renommé puis fusionné : la cible reconnaît l'annonce rattachée, ou écrite sous l'un ou l'autre nom, et ne laisse pas écarter sa carte ; un autre quartier reste refusé.
- [x] AC2 — Ancien nom repris : la cible posée sur lui reconnaît les deux quartiers, celle posée sur le nom neuf un seul.
- [x] AC3 — Ville renommée : même résultat pour une cible par ville et pour la ville d'un quartier.
- [x] AC4 — La variante d'un quartier ou d'une ville, renommé ou fusionné, rend le nom actuel, et rejoint son document dans l'index des suggestions.

## Hors périmètre

- Les annonces déjà extraites ne sont pas rattachées de nouveau aux cibles : le lien se refait à leur prochain changement d'étape.
- Une cible en double, l'une sous l'ancien nom et l'autre sous le nouveau.

## Notes d'implémentation

- `SuggestionIndexBuilder::withAliases()` compare toujours au nom courant, sans effet : l'index lit aussi les variantes par `DatabasePlaceLexicon::entries()`. Un premier correctif y a été écrit puis retiré, son ablation restait verte.
- Ablations, une par une. Radar : quartier désigné, 2 rouges ; ville désignée, 1 ; écritures d'une carte, quartier 1 et ville 1 ; annonce rattachée jugée par son texte, 1. Lexique : recherche par le nom courant, 3 rouges, dont celui des suggestions ; nom courant d'abord, 1 ; filtre de ville, 1.
