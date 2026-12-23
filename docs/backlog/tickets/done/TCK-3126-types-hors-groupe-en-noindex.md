---
id: TCK-3126
title: "La recherche par un type hors des types regroupés ne s'indexe plus"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-256--référencement-et-pages-de-lieu"
tags: [front, seo, lieux, pistes, adr-0141]
---

## Objectif utilisateur

Une personne qui cherche un entrepôt ou un garage le trouve sur `/properties` ; les moteurs, eux, ne reçoivent
que les pages que le référencement a choisies.

## Contexte

Réf : **P256.02** du fichier de pistes, `retenu · autonome` (A1 : ADR-0141 § 2, les types `warehouse`, `factory`,
`farm`, `hotel`, `resort`, `garage`, `parking` et `other` « se cherchent sur `/properties` et ne s'indexent pas »).

La liste était canonique d'elle-même, sans `robots`, pour chacun de ces types.

## Contraintes strictes (métier)

- La recherche, ses résultats et sa canonique ne changent pas.
- La liste des types vient de `groupeDuType()`, jamais d'une seconde énumération.

## Delta à produire

- [x] `generateMetadata` de la liste : `noindex, follow` quand le type retenu n'a pas de groupe.
- [x] Tests dans `metadata.test.ts`.

## Critères d'acceptation

- [x] AC1 — Chacun des huit types, seul ou avec un contrat : `noindex, follow`, canonique inchangée.
- [x] AC2 — Chacun des types regroupés : aucune clé `robots`.

## Hors périmètre

- Ce que valent un contrat seul ou un type regroupé sans lieu (`?contract_type=rent`, `?type=villa`) : l'ADR ne le
  dit pas, c'est une décision (V6).

## Notes d'implémentation

- Le bloc de TCK-675 (« liste vide ») prenait `factory` pour exemple de page indexable, contre l'ADR : il prend
  maintenant `land`.
- Rouge avant correctif, donc ablation : 8 cas sur 71, un par type.
