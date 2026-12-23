---
id: TCK-3125
title: "Les états des lieux listés depuis un bien suivent la règle de lecture de la fiche"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, inventory, lecture, pistes, adr-0138]
---

## Objectif utilisateur

Qui ouvre la liste des états des lieux d'un bien n'y voit que ceux qu'il a le droit de lire.

## Contexte

Réf : **P257.06** du fichier de pistes.

`GET /api/properties/{property}/inventories` jugeait le droit de voir le bien, puis rendait tous ses états des lieux.
La liste générale et la fiche passent, elles, par `InventairesLisibles`.

## Contraintes strictes (métier)

- ADR-0138 : une liste applique la règle de la fiche, jugée sur l'agence du profil actif (§ 5).
- La route reste : elle n'a pas d'appelant au front, mais son retrait n'est pas demandé.

## Delta à produire

- [x] `InventoryController::indexForProperty` : `InventairesLisibles::restreindre`.
- [x] `ListeEtFicheParityTest` : la route imbriquée.

## Critères d'acceptation

- [x] AC1 — Pour chaque acteur qui lit un bien, la route rend exactement les états des lieux dont la fiche s'ouvre pour lui.
- [x] AC2 — Le personnel et le bailleur du bien gardent la même liste qu'avant.

## Hors périmètre

- Les écritures sur l'état des lieux d'un bien supprimé (P257.01, P257.02), qui restent au porteur.

## Notes d'implémentation

- Le décor commun de la parité n'avait aucun bien de l'agence A saisi par le compte actif dans B : sans lui,
  la comparaison est verte même sans le correctif. Le test l'ajoute, et vérifie qu'au moins une fiche est refusée à un
  lecteur du bien.
- Ablation : `restreindre` retiré → rouge (la route rend 8 lignes, une seule s'ouvre).
