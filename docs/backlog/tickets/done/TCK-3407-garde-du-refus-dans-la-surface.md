---
id: TCK-3407
title: "Une garde refuse un toast d'erreur dans une surface où l'on tape"
status: done
phase: P1
family: technique
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, tests, garde, erreurs, pistes, adr-0133]
---

## Objectif utilisateur

Empêcher le retour, dialogue par dialogue, du défaut corrigé par P287.04 et P287.05.

## Contexte

Réf : **P287.08** du fichier de pistes. ADR-0133 § 14 n'était gardée que pour le contact sans compte (TCK-3260).

## Delta à produire

- [x] Relevé statique `src/lib/__tests__/refus-dans-la-surface.test.ts` : les fichiers qui rendent une surface et un champ, et lèvent un toast d'erreur.
- [x] Chaque site d'aujourd'hui est motivé, ou en dette sous un plafond qui ne peut que baisser (3 fichiers).

## Critères d'acceptation

- [x] AC1 — Un cas neuf rougit, un second toast dans un fichier déjà motivé aussi.
- [x] AC2 — Une exception devenue inutile rougit.
- [x] AC3 — Aucun seuil existant n'est resserré.

## Hors périmètre

- Les simples confirmations (P287.03, P287.06), qui attendent le porteur.
- La correction des trois fichiers en dette : P287.03.

## Notes d'implémentation

- Limite : un toast levé par le parent du dialogue, ou un formulaire dans un autre fichier que sa surface, n'est pas vu ; l'en-tête du test le dit.
- Ablation : `AttribuerDialog` puis `dialogues-de-la-visite` remis à leur version d'avant, 1 rouge chacun, le fichier nommé.
