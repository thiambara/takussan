---
id: TCK-3226
title: "La méthode ne promet plus que le nombre d'annonces d'une case cachée reste inconnu"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-266--indice-des-prix-demandés"
tags: [front, i18n, indice, pistes, adr-0141]
---

## Objectif utilisateur

Lire une promesse que l'indice tient.

## Contexte

Réf : **P266.07** du fichier de pistes.

Une case « toutes tailles » se publie à côté de ses tranches de chambres, chacune avec son échantillon : la différence donne
le nombre d'annonces de la tranche cachée, que la page disait ne pas donner.

## Décision du porteur

> corriger la phrase, pas le calcul : la page de méthode dit qu'une case sous le seuil n'apparaît pas et qu'aucun prix n'en est donné, sans plus promettre que son nombre d'annonces ne peut pas se déduire ; `fr` et `en`, le `wo` reprenant le français

## Contraintes strictes (métier)

- Le calcul et l'API ne changent pas : aucun prix d'une case sous le seuil ne sort.

## Delta à produire

- [x] `priceIndex.method.points.threshold.body` en `fr` et `en`, `wo` reprenant le français.
- [x] Test dans `surface-de-l-indice.test.tsx`.

## Critères d'acceptation

- [x] AC1 — La page dit que la case n'apparaît pas et qu'aucun prix n'en est donné, sans rien dire de son nombre d'annonces, en `fr` et `en`.

## Hors périmètre

- Cacher l'échantillon ou les tranches voisines.

## Notes d'implémentation

- L'API ne sert toujours pas la taille d'échantillon d'une case non publiée ; seule la promesse publique est retirée.
