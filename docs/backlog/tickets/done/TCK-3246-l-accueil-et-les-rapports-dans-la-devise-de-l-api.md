---
id: TCK-3246
title: "L'accueil, les rapports et la console affichent la devise que l'API rend"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [front, accueil, rapports, console, devises, pistes]
---

## Objectif utilisateur

Une agence réglée en euros lit des euros à l'accueil et dans ses rapports ; deux devises donnent deux montants.

## Contexte

Réf : **P268.09** du fichier de pistes. Ces écrans passaient `'XOF'` en dur au formateur. Depuis TCK-3242, l'API rend la devise de chaque montant et les autres devises.

## Décision du porteur

validé — l'accueil et les rapports affichent la devise rendue par l'API avec chaque montant, livrés avec P268.06 ; aucun `'XOF'` en dur dans les fichiers cités ni dans ceux que la mesure ajoute ; tests : une réponse en EUR s'affiche en euros, deux devises donnent deux montants

## Delta à produire

- [x] `lib/format/par-devise.ts` : `montantsLus()` lit une clé, sa `currency` et ses `other_currencies` ; `direLeChiffre()` les écrit.
- [x] Accueil (« Ce mois », « Loyers du mois »), tuiles, réglage des indicateurs et alertes : la devise rendue, puis les autres.
- [x] Graphiques : le tracé reste dans la devise de l'agence, le total dit chaque devise et « Voir le tableau » a une ligne par devise.
- [x] Console : bandeau du mois, courbe du revenu, liste et fiche des agences.

## Critères d'acceptation

- [x] AC1 — Une réponse en EUR s'affiche en euros, sans « F ».
- [x] AC2 — Deux devises : « 100 k F + 1 k € », jamais la somme.
- [x] AC3 — Plus aucun `'XOF'` en dur dans les fichiers cités par l'entrée et par sa mesure, `ModesDeLaListe.tsx` excepté (P268.10).

## Hors périmètre

- `ModesDeLaListe.tsx` et l'espace du locataire : P268.10.
- Aucune conversion, aucun changement de dessin.

## Notes d'implémentation

- Une réponse sans `currency` (API d'avant) garde l'ancien affichage.
- Deux devises n'ont pas d'échelle commune : un seul axe les aurait faussées, d'où le tracé dans la devise de l'agence.
- Une agence dont l'attendu est nul dans sa devise mais pas dans une autre garde « sur … attendus ».
- Le revenu d'une autre devise, à la console, n'est que ses commissions : les abonnements sont dans la devise de la plateforme.
- Ablation : 15 rouges, dont les 15 tests neufs.
