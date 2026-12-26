---
id: TCK-4014
title: "Une reprise au bailleur s'annonce à l'agence et au bailleur, à son montant net"
status: done
phase: P1
family: evolution
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-346--ce-quun-amendement-dadr-chiffre-ou-nomme-et-que-le-code-livré-ne-tient-pas"
tags: [payments, payouts, notifications]
---

## Objectif utilisateur

L'agence sait ce qu'elle a à reprendre, et le bailleur de combien son prochain reversement baissera.

## Contexte

Réf : **P346.05** du fichier de pistes, `validé`. Un loyer reversé puis remboursé n'avertissait pas l'agence, et disait au bailleur les 150 000 F rendus au locataire, jamais les 135 000 F qu'il doit.

## Décision du porteur

> à chaque reprise, quel que soit le chemin du remboursement, deux avis par des codes neufs, émis après la validation de la transaction qui la crée : à l'agence (les personnes qui préparent les reversements), le bien et le net à reprendre ; au bailleur, que son prochain reversement baissera, et de combien ; quand une reprise naît, l'avis du bailleur remplace `lease_payment.refunded_landlord`, qui reste dans les autres cas ; celui du locataire ne change pas ; tests : une reprise → un avis à l'agence et un au bailleur, au net de la reprise ; webhook rejoué → aucun de plus ; pièce jamais reversée → aucun avis de reprise ; le montant annoncé est celui de la reprise écrite, que P346.01 corrige ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- Code `payout.clawback_recorded` : `amount` (net de la reprise), `property`, `landlord` ; à chaque membre actif qui tient `payouts.create`
- Code `payout.clawback_recorded_landlord` : `amount`, `property` ; au bailleur
- Cible des deux : l'onglet des reversements

## Delta à produire

- [x] `PayoutClawbackRecorded`, émis par `PayoutClawbacks` là où la reprise s'écrit, distribué après la validation
- [x] `NotifyPartiesOfPayoutClawback` ; `NotifyPartiesOfRentRefund` tait `lease_payment.refunded_landlord` quand une reprise est née
- [x] Textes `fr` et `en`, texte français en `wo`, à l'API et au front

## Critères d'acceptation

- [x] Une reprise : un avis à l'agence, un au bailleur, au net ; l'avis du locataire ne change pas
- [x] Webhook rejoué : aucun de plus
- [x] Pièce jamais reversée : l'avis d'avant, aucun avis de reprise
- [x] Acompte remboursé à la main : mêmes avis

## Hors périmètre

- Les avis au bailleur d'une pénalité payée seule et d'un acompte remboursés restent, à côté de celui de la reprise : la décision ne nomme que `lease_payment.refunded_landlord`

## Notes d'implémentation

- Un remboursement qui rend le loyer ET sa pénalité écrit deux reprises, donc deux avis, chacun à son net.
- Un bailleur qui est aussi du personnel ne reçoit que l'avis du bailleur.
- Ablations : sans l'événement 2 rouges, sans le remplacement 1, avec la somme rendue au lieu du net 2.
