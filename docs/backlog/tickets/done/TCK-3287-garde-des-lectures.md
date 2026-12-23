---
id: TCK-3287
title: "Une garde refuse une lecture en échec rendue comme un état vide"
status: done
phase: P1
family: technique
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, tests, garde, erreurs, pistes]
---

## Objectif utilisateur

Empêcher le retour, écran par écran, du défaut corrigé par P269.01 à P269.11.

## Contexte

Réf : **P269.12** du fichier de pistes. Les mutations ont leur garde statique (TCK-2220) ; les lectures n'en avaient aucune. Relevé : 673 lectures, dont 119 au départ du lot sans lecture de l'erreur dans une fonction qui juge un état vide, 97 après.

## Delta à produire

- [x] Test vitest de relevé statique `src/lib/__tests__/lectures-chemin-d-erreur.test.ts`.
- [x] 66 lectures rangées « sans danger », avec leur motif ; 31 laissées en dette, avec ce que l'écran laisse croire, sous un plafond qui ne peut que baisser.

## Critères d'acceptation

- [x] AC1 — Une lecture neuve qui tait son échec à côté d'un état vide rougit.
- [x] AC2 — Une exception devenue inutile rougit.
- [x] AC3 — Aucun seuil existant n'est resserré.

## Hors périmètre

- La correction des 31 lectures en dette : elles sont lues dans le code, non mesurées.

## Notes d'implémentation

- Le relevé juge que l'échec est lu, pas qu'il est bien dit ; il ne voit ni un vide rendu par un enfant, ni un crochet qui compose plusieurs lectures.
- Ablation : trois composants d'avant le lot remis, le test nomme les trois.
