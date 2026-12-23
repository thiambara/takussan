---
id: TCK-3155
title: "Les appuis d'un brouillon nomment le bail, le paiement ou l'engagement"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [front, messagerie, copilote, pistes, adr-0131]
---

## Objectif utilisateur

L'agent qui relit un brouillon voit sur quoi il s'appuie : un bail, un paiement, un engagement.

## Contexte

Réf : **P261.04** du fichier de pistes.

L'API nomme l'objet dans `objet_type`, que le front perdait. Toutes les puces disaient « Objet du fil ». Le test du
composeur doublait l'API avec une forme qu'elle ne rend pas.

## Contraintes strictes (métier)

- Les libellés existants suffisent ; un autre type d'objet garde « Objet du fil ».

## Delta à produire

- [x] `objet_type` est lu, et sert au libellé, à l'icône et à la clé de la puce.
- [x] Le double du test du composeur prend la forme réelle de l'API.
- [x] Test `BrouillonDuComposeur.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Bail, paiement et engagement portent chacun leur nom ; un bien garde « Objet du fil ».
- [x] AC2 — Des objets de types différents et de même identifiant n'ont pas la même clé.

## Hors périmètre

- Les sources de « Demander au fil », qui disent « Objet du fil ».

## Notes d'implémentation

- Sources d'une réponse et appuis d'un brouillon ont la même forme : une seule lecture les sert.
- Ablation : sans la lecture du type, le test des puces et ceux du composeur rougissent ; sans le type dans la clé,
  celui des puces.
