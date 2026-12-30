---
id: TCK-3234
title: "Le relevé, le carnet et le départ d'un bailleur : un total par devise"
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
tags: [api, front, bailleurs, devises, pistes]
---

## Objectif utilisateur

L'agence lit la liste de ses bailleurs, leurs relevés et leurs soldes même quand l'un d'eux a encaissé un loyer en euros, et chaque montant se lit dans sa devise.

## Contexte

Réf : **P268.01** du fichier de pistes. La garde `payout.mixed_currencies`, faite pour écrire un reversement, refusait aussi toutes les lectures qui passent par `PayoutCalculator::compute()`.

## Décision du porteur

validé — la lecture se sépare de la garde d'écriture : le relevé, le carnet des bailleurs, la fiche, la préparation et l'écran de départ rendent un total par devise, celle de l'agence d'abord, sans conversion ni addition entre devises ; un départ n'est soldé que si chaque devise l'est ; `payout.mixed_currencies` ne reste qu'à la création d'un reversement ; tests : un loyer en EUR encaissé → ces lectures rendent 200, les totaux en XOF inchangés ; spec : ADR-0039, amendée par la session

## Delta à produire

- [x] `PayoutCalculator::computeByCurrency()` pour les lectures ; `compute()` et sa garde ne restent qu'à la création d'un reversement.
- [x] `other_currencies` (forme de TCK-3192, absent quand tout est dans une devise) : totaux, solde, pénalités et biens du relevé, carnet et son résumé, fiche, préparation, inventaire du départ, rectificatif (`delta_other_currencies`), CSV et PDF.
- [x] Un départ n'est soldé que si chaque devise l'est ; un trop-versé dans une devise ne compense pas l'autre.
- [x] Écrans : « Loyers » du bailleur, relevé lu par l'agence, dialogue de reversement, carnet, fiche et départ.

## Critères d'acceptation

- [x] AC1 — Un loyer en EUR encaissé : liste, fiche, relevé (agence et bailleur), préparation et départ rendent 200, les totaux en XOF inchangés.
- [x] AC2 — Un solde en EUR seul bloque le départ et compte dans « avec un reste à verser ».
- [x] AC3 — `POST /api/payouts` avec une pièce hors devise rend toujours 422 `payout.mixed_currencies`.
- [x] AC4 — Les écrans disent « 90 000 F + 900,00 € », jamais la somme.

## Hors périmètre

- Le tri `-remaining_to_pay` du carnet range par le solde dans la devise de l'agence.
- `PayoutService::create` impute une reprise sans lire sa devise ; un reversement étant toujours dans la devise de l'agence, le cas suppose qu'elle en ait changé (P268.04).
- L'envoi mensuel des relevés : P268.02.

## Notes d'implémentation

- Le dialogue de reversement montre les totaux des autres devises sous ceux de l'agence, sans les ajouter : ils n'entrent pas dans le reversement.
- Avant correctif : 6 tests d'API rouges sur 6, 422 au lieu de 200. Ablation du front (les autres devises tues par `montantsDe`) : 5 rouges sur 5.
