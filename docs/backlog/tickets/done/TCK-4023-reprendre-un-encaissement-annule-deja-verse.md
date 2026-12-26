---
id: TCK-4023
title: "Reprendre au bailleur un encaissement annulé qui lui a déjà été versé"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-4021]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [api, front, paiements, reversements, pistes]
---

## Objectif utilisateur

Annuler un encaissement déjà versé au bailleur est permis : sa part nette se reprend sur son reversement suivant.

## Contexte

Réf : **P349.03** du fichier de pistes. Une ligne encaissée par erreur et reversée ne se corrigeait plus : un reversement payé ne s'annule pas, et une reprise ne naissait que d'un remboursement. Règle : ADR-0158, point 5, et ADR-0039 (amendement du 2026-10-24).

## Décision du porteur

> ADR-0158, point 5, livré avec P349.01 ou après elle : l'annulation d'un encaissement déjà versé au bailleur est permise et crée une reprise de sa part nette, imputée au reversement suivant par `PayoutClawbacks`, selon ADR-0039 (amendement du 2026-10-24) ; tant que le reversement n'est pas versé, l'annulation est refusée et l'écran dit de l'annuler d'abord ; aucune ligne ne se décoche dans le dialogue du reversement ; tests : loyer de 200 000 reversé à 180 000 net, puis annulé → reprise de 180 000 au reversement suivant ; reversement en préparation ou approuvé → 422 ; loyer payé de nouveau ensuite → compté une fois, la reprise gardée ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Tant que le reversement n'est pas versé, l'annulation est refusée et nomme le reversement à annuler.
- Aucune ligne ne se décoche dans le dialogue du reversement.
- Le relevé du mois déjà versé ne change pas ; la reprise est une ligne du mois de l'annulation.
- Aucune colonne ni index neufs.

## Delta à produire

- [x] `EncaissementDejaVerse` : l'encaissement annulé part sur une ligne à lui, `cancelled`, que le pivot du reversement et la reprise désignent ; l'échéance d'origine redevient due et peut se reverser de nouveau.
- [x] `PayoutClawbacks::recordRefund` sur cette ligne, au net de commission.
- [x] Le dialogue d'annulation dit que la part versée sera reprise.

## Critères d'acceptation

- [x] AC1 — Loyer de 200 000 versé à 180 000 net, puis annulé → reprise de 180 000 au reversement suivant.
- [x] AC2 — Reversement en attente ou approuvé → 422.
- [x] AC3 — Payé de nouveau → compté une fois, la reprise gardée ; une seconde erreur se reprend encore.

## Hors périmètre



## Notes d'implémentation

- Pourquoi une ligne de plus : `payout_lease_payment` porte un index unique par échéance. Laissée sur le pivot, l'échéance vraiment payée ensuite n'aurait plus jamais été reversée. L'échéancier montre donc une ligne « Annulée » en plus.
- Un pivot sans copie (antérieur à TCK-2017) ne crée pas de reprise, comme pour un remboursement : il se lit au jour.
- Ablation : sans la reprise → 1 rouge, celui du reversement versé.
- La reprise d'une saisie annulée n'envoie pas l'avis de TCK-4014, qui dit la somme « remboursée au payeur » : `recordRefund(…, rembourse: false)`. Trouvé en fusionnant `pre-dev` ; 3 rouges sans le drapeau (loyer, pénalité, acompte).
