---
id: TCK-3473
title: "La préparation d'un reversement annonce la reprise due et le net qui sera enregistré"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [back, front, paiements, reversements, pistes]
---

## Objectif utilisateur

L'agent qui prépare un reversement lit le net que le bailleur recevra vraiment, et sait s'il faudra une approbation.

## Contexte

Réf : **P281.01** du fichier de pistes, `validé`. Critère accordé : V1 (net annoncé et jugement d'approbation). ADR-0039 est déjà amendé par la session (2026-12-24, point 2). La création imputait la reprise, la préparation l'ignorait.

## Décision du porteur

> la préparation rend la reprise imputée et le net après reprise, par `PayoutClawbacks::outstanding()` et `plan()`, et juge le besoin d'approbation sur ce net ; le dialogue en montre la ligne, et la ressource du reversement créé la rend ; ce qui est enregistré ne change pas ; tests : préparation et création donnent le même net et le même besoin d'approbation, sans reprise, reprise partielle, reprise totale ; spec : ADR-0039, écrite ou amendée par la session

## Contrat de données

- `GET /api/payouts/preparation` : `totals.clawback` (clé neuve) ; `totals.net` est le net après reprise ; `requires_approval` se juge sur ce net.
- `PayoutResource` : `clawback_amount`, nul sans reprise. La colonne existait.

## Delta à produire

- [x] `PayoutClawbacks::applyTo()` : imputation et net après reprise, écrits une fois, lus par la préparation et par la création.
- [x] `PayoutPreparationService::prepare()`, `PayoutResource`.
- [x] Dialogue de préparation : la ligne « Reprise », seulement s'il y en a une.
- [x] Tests : `PayoutClawbackTest`, `CreatePayoutDialog.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Sans reprise, reprise partielle, reprise totale : préparation et création donnent la même reprise, le même net et le même besoin d'approbation.
- [x] AC2 — Le dialogue montre la reprise quand il y en a une, et rien sinon.
- [x] AC3 — Ce qui est enregistré ne change pas.

## Hors périmètre

- La ligne de reprise sur la fiche d'un reversement (`PayoutDetailDialog`) : la ressource la rend, l'écran ne la montre pas encore.

## Notes d'implémentation

- `totals.net` change de sens au lieu d'une seconde clé : un net négatif n'impute aucune reprise (`plan()` part de zéro), il reste donc négatif et le refus `payout.net_negative` ne bouge pas.
- `CreatePayoutDialog.test.tsx` est passé au harnais (`doublerLApi`, `rendre`), ses cas d'avant compris (ADR-0140).
- Ablations, chacune remise : approbation jugée sur le net avant reprise → 2 rouges sur 7 ; net après reprise non rendu → 2 rouges ; ligne absente de l'écran → 1 rouge.
