---
id: TCK-3128
title: "Le fil d'Ariane d'une location à la nuit mène aux séjours courts de la ville"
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

Une personne qui regarde un logement loué à la nuit et suit « Dakar » dans le fil d'Ariane arrive sur les
séjours courts de la ville, pas sur des loyers mensuels.

## Contexte

Réf : **P256.03** du fichier de pistes, `retenu · autonome` (A1 : ADR-0141 § 2, la période journalière ou
hebdomadaire va à `short-stay`). Suite de P35.05 (TCK-839) : le lien gardait le contrat, sans lire la période.

## Contraintes strictes (métier)

- Le partage des périodes est celui de `CompteursDuLieu::definitions()` : le lien mène à une liste qui
  contient le bien.
- Le repli existant tient : facette non indexable → page de la ville → libellé.

## Delta à produire

- [x] `hrefDeLaVille` : `daily` et `weekly` visent `/short-stay`.
- [x] Tests dans `jsonld-fil-d-ariane.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Nuit, semaine : `/places/{ville}/short-stay` ; mois, année, période absente : `/rent`.
- [x] AC2 — Seule la facette de l'autre période est indexable : la page de la ville, sinon un libellé.
- [x] AC3 — Un bien à vendre reste à `/sale`.

## Hors périmètre

- Le maillon « Louer », qui mène à la recherche libre par contrat.

## Notes d'implémentation

- Rouge avant correctif, donc ablation : 2 cas sur 19 (nuit et semaine).
