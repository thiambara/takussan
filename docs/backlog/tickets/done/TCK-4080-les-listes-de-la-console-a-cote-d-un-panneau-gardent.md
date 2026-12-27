---
id: TCK-4080
title: "Les listes de la console à côté d'un panneau gardent leur colonne de texte"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-380--les-tables-de-la-console-à-côté-dun-panneau"
tags: [front, console, responsive, pistes]
---

## Objectif utilisateur

Sur une tablette ou un petit portable, l'opérateur lit le bien, l'agence, l'événement ou le motif de chaque ligne.

## Contexte

Réf : **P380.01**, **P380.02**, **P380.03**, **P380.04** du fichier de pistes. Une table à colonnes fixes donnait à sa seule colonne sans largeur ce qui restait à côté du panneau : souvent 0 px entre 768 et 1 279 px.

## Décision du porteur (déléguée)

> La table défile dans son cadre ; aucune colonne n'est retirée.
>
> Le panneau de la mesure passe à côté dès `xl` au lieu de `lg`.

## Contraintes strictes (métier)

- Dessin de la console inchangé.
- ADR-0107 : largeurs en `[Nrem]`, que l'échelle dense de `lg` ne réduit pas.

## Delta à produire

- [x] `largeurMinimaleDeTable` et la propriété `colonneLibre` de `DataTable`.
- [x] Posée sur dix listes ; minimum en `rem` sur quatre autres.
- [x] Une garde de test refuse une table à colonnes fixes de la console sans minimum.

## Critères d'acceptation

- [x] AC1 — À 768 et 1 024 px, « Bien · locataire » garde 168 px et la table défile dans son cadre.
- [x] AC2 — À 1 279 px, aucune de ces tables ne défile.

## Hors périmètre

- Le portefeuille de crédits (P338.03).
- Les listes d'une agence (`/app`).
