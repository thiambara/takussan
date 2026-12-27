---
id: TCK-3629
title: "Un loyer daté du mois clos mais saisi après le 1er a son relevé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, bailleurs, releves, pistes]
---

## Objectif utilisateur

Le bailleur dont le loyer est saisi en retard reçoit quand même son relevé du mois, et ce relevé est figé.

## Contexte

Réf : **P299.09** du fichier de pistes, `validé` par le porteur. `payouts:send-owner-statements` passe le 1er et ne lit que le mois précédent : un loyer payé le 30 novembre et saisi le 2 décembre n'avait ni avis ni instantané, ni alors ni plus tard.

## Décision du porteur

> le 1er, après le mois précédent, la commande reprend l'avant-dernier mois pour les seuls bailleurs qui y ont un encaissement et n'ont ni instantané ni marque d'envoi, avec l'avis d'aujourd'hui et son instantané, sans remonter plus loin ; tests : loyer de novembre saisi le 2 décembre → le 1er janvier, un avis et un instantané de novembre, un seul au rejeu ; bailleur déjà avisé → aucun second avis ; spec : ADR-0039, écrite ou amendée par la session

## Delta à produire

- [x] `SendOwnerStatements` : sans `--period`, le mois précédent, puis l'avant-dernier en rattrapage.
- [x] `OwnerStatementSnapshots::exists()` : un bailleur déjà avisé pour ce mois est laissé tel quel.
- [x] Tests : `OwnerStatementSnapshotTest`.

## Critères d'acceptation

- [x] AC1 — Loyer du 30 novembre saisi le 2 décembre : avis et instantané au passage du 1er janvier.
- [x] AC2 — Bailleur déjà avisé pour novembre : aucun second avis, l'instantané ne bouge pas.
- [x] AC3 — Le rattrapage ne remonte pas au-delà de l'avant-dernier mois, et `--period` ne traite que le mois nommé.

## Hors périmètre

- Un loyer saisi plus d'un mois après son passage reste sans avis.

## Notes d'implémentation

- Le rattrapage saute sur l'instantané, pas seulement sur la marque de cache : celle-ci expire à 40 jours et peut être vidée.
- Limite : si l'avis échoue après l'écriture de l'instantané, le rattrapage ne le reprend pas ; seule une relance avec `--period` le fait, la marque ayant été rendue.
- Ablations : instantané non lu, 1 rouge ; trois mois en arrière au lieu de deux, 3 ; marque ignorée, 1.
