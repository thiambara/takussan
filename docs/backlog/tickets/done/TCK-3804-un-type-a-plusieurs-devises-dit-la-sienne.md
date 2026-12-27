---
id: TCK-3804
title: "Un type qui porte d'autres devises dit la sienne"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [front, garde, devises, pistes]
---

## Objectif utilisateur

Un montant en euros ne peut plus s'écrire en francs sans qu'un test le dise.

## Contexte

Réf : **P328.08** du fichier de pistes. Une `currency` absente ne produit rien de visible : `montantsLus` tait les autres devises, `montantsDe` écrit des francs. C'est ce qui a laissé passer P328.01 (TCK-3794) et P328.03 (TCK-3798). Étend le contrat des types de TCK-3560.

## Delta à produire

- [x] `contrat-de-l-api.test.ts` : `AdminAgency` face à sa ressource, les clés de `lignes()` en exceptions citées.
- [x] Même fichier : tout type de `src` qui porte `other_currencies` porte `currency`, hors exceptions nommées avec leur raison.

## Critères d'acceptation

- [x] AC1 — Retirer `currency` d'`OwnerProfileSummary`, ou de `lignes()` côté API, fait rougir.
- [x] AC2 — Une exception devenue inutile fait rougir.
- [x] AC3 — La forme `AvecAutresDevises` est vue, par `extends` comme par intersection.

## Hors périmètre

- `montantsLus` et `montantsDe` ne changent pas.
- Un refus général côté API : `month()` et `MonthlyFigures` servent des francs par construction, sans `currency`.

## Notes d'implémentation

- Le recensement lit le type, pas ce que la réponse porte vraiment : `currency?` facultative suffit à le satisfaire. C'est le contrat par ressource, et les tests de l'API, qui tiennent la valeur.
- `OwnerProfileSummary` n'entre pas au contrat : sa ressource étale ses attributs, forme que ce test ne lit pas.
- 17 exceptions, dont 3 chiffres de la plateforme ; les autres sont des blocs dont le parent ou l'écran appelant dit la devise.
- Ablations : `currency` ôtée d'`OwnerProfileSummary`, 1 rouge ; ôtée de `lignes()`, 1 rouge.
