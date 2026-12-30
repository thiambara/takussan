---
id: TCK-3767
title: "Le lien de paiement laisse lire la quittance trente jours pleins, et une relance ne porte plus un lien mourant"
status: done
phase: P1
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
    - "docs/models-spec.md#84-leasepaymentlink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-325--deux-échéances-sur-le-même-objet-dont-la-plus-courte-défait-la-plus-longue"
tags: [backend, payment, pay-link, receipt, pistes]
---

## Objectif utilisateur

Un locataire sans compte lit sa quittance pendant trente jours, même s'il a payé la veille de la fin de son lien.

## Contexte

Réf : **P325.07** du fichier de pistes. Au paiement, le lien gardait la plus courte de deux dates : sa fin d'origine, ou trente jours après. Payé au 59e jour, le SMS de quittance portait un lien d'un jour ; une relance tardive aussi.

## Décision du porteur

> au règlement, le lien laisse lire la quittance trente jours pleins, même au-delà de sa fin d'origine ; une relance porte un lien neuf quand il reste moins de sept jours à l'ancien, alors révoqué ; tests : payé au 59e jour → quittance lisible au 29e jour après, fermée au 31e ; relance à cinq jours de la fin → lien neuf ; à dix jours → le même ; spec : ADR-0051, écrite par la session

## Delta à produire

- [x] `LeasePaymentLinkService::effectiveExpiry()` : trente jours pleins après le règlement, même au-delà de la fin d'origine.
- [x] `tokenFor()` : tant que rien n'est réglé, un lien à moins de sept jours de sa fin est révoqué et remplacé (`RELANCE_JOURS`).

## Critères d'acceptation

- [x] Payé au 59e jour → quittance lisible au 29e jour après, fermée au 31e.
- [x] Relance à cinq jours de la fin → lien neuf, l'ancien révoqué ; à dix jours → le même.
- [x] Un lien mort avant le paiement ne revit pas ; un remboursement n'ouvre pas plus que le paiement.

## Hors périmètre

- ADR-0051 § 1 et `docs/` : « spec : ADR-0051, écrite par la session » — l'ADR dit encore que le paiement ne fait que raccourcir le lien.
- Le réglage des durées par agence.

## Notes d'implémentation

- Aucune colonne neuve : la fin effective se calcule à la lecture, `expires_at` garde la fin d'origine.
- Un règlement arrivé APRÈS la fin du lien n'allonge rien : sinon, un vieux SMS redeviendrait lisible. La quittance part alors sous un lien neuf.
- Le geste « lien de paiement » de l'agence passe par la même méthode : à moins de sept jours, il rend lui aussi un lien neuf.
- Ablations : l'allongement → 1 rouge ; le lien mort qui revivrait → 1 rouge ; la relance → 1 rouge.
