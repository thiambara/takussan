---
id: TCK-3914
title: "Une visite confirmée depuis l'accueil le dit, même quand sa ligne disparaît"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-dun-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, pistes]
---

## Objectif utilisateur

La personne qui confirme une visite depuis l'accueil lit que c'est fait, et surtout que le SMS au visiteur n'est pas parti.

## Contexte

Réf : **P336.01** du fichier de pistes. L'avis était un rappel donné à `mutate()`. La liste relue retire la ligne, et les rappels d'un composant démonté ne jouent pas : selon l'ordre des lectures, rien ne se disait. TCK-590 veut qu'un SMS retenu soit affiché.

## Contraintes strictes (métier)

- Les textes ne changent pas.
- Un 403 retire toujours le geste ; tout autre refus se dit et garde la ligne.

## Delta à produire

- [x] `LigneDeVisite` et `CarteDeVisite` attendent la promesse de `mutateAsync`, succès comme échec.

## Critères d'acceptation

- [x] AC1 — Liste relue avant la pastille, API qui rend `sms_sent: false` : les deux avis sont levés, au bureau et sur la carte du bailleur.

## Hors périmètre

- L'ordre entre le succès et la relecture : TCK-3916.

## Notes d'implémentation

- L'état d'avant le correctif tient lieu d'ablation : dans les deux tests, aucun avis.
