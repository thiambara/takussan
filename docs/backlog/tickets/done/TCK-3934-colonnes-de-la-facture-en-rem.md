---
id: TCK-3934
title: "Créer une facture : la colonne du prix suit la police du navigateur"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-338--police-agrandie-dans-la-console-la-réservation-lonboarding-et-app-avec-des-données"
tags: [front, factures, formulaire, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Une personne qui agrandit la police de son navigateur lit en entier le prix qu'elle saisit.

## Contexte

Réf : **P338.05** du fichier de pistes. Les colonnes d'une ligne de facture étaient fixées à 110, 130 et 40 px, alors que le texte et les marges du champ suivent la police : à 24 px, un prix de sept chiffres était coupé.

## Contraintes strictes

- Même rendu à 16 px (ADR-0107 § 4).

## Delta à produire

- `CreateInvoiceDialog.tsx` : colonnes `6.875rem`, `8.125rem`, `2.5rem`.
- Garde `src/app/__tests__/colonnes-de-formulaire.test.ts` : aucune colonne de grille en px dans un fichier qui porte des champs, hors quatre colonnes de page nommées et motivées.

## Tests

La garde, rouge avant (elle nommait `CreateInvoiceDialog.tsx`), verte après ; les deux fichiers de test du dialogue restent verts.

## Hors périmètre

Un prix de huit chiffres (45 000 000) reste coupé de quelques pixels sous `lg`, police d'usine comprise : la colonne fait la même taille relative qu'avant.

## Notes d'implémentation

Largeur utile du champ prix, en px, relevée au navigateur (même banc que TCK-3932, en Arial) :

| Fenêtre / police | Avant | Après | 4500000 | 45000000 |
|---|---|---|---|---|
| 700 / 16 | non relevé | 80 | 74 | 85 |
| 800 / 20 | 68 | 101 | 93 | 106 |
| 1000 / 24 | 56 | 121 | 111 | 128 |
| 1366 / 16 | 84 | 84 | 58 | 67 |
| 1366 / 20 | 74 | 107 | 73 | 84 |
| 1366 / 24 | 56 | 121 | 97 | 112 |
| 1600 / 24 | 64 | 129 | 88 | 101 |

La description garde 384 px utiles à 1000 / 24 et 392 à 1366 / 24 ; la ligne ne déborde nulle part.
