---
id: TCK-3860
title: "L'historique des paiements se relit après tout geste sur une échéance"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-322--page-de-lespace-restaurée-par-précédent-après-un-geste-fait-sur-la-page-suivante"
tags: [front, baux, paiements, cache, pistes]
---

## Objectif utilisateur

Un loyer encaissé sur le bail cesse aussitôt d'être « en retard » sur l'accueil du bailleur, la fiche du bien et l'historique.

## Contexte

Réf : **P322.05**. Ces écrans lisent `['payments', 'history']`, fraîche cinq minutes, que les écritures du bail ne périmaient pas. Seul « Impayés » la relisait, à la main.

## Delta à produire

- [x] `['payments', 'history']` dans les clés d'encaissement, de pénalité réglée, d'échéancier généré et de loyers manquants émis.
- [x] `Impayes.tsx` : les deux relectures à la main sont retirées.
- [x] Garde : `agency-reporting.relecture.test.tsx` recense ces gestes pour l'historique.

## Critères d'acceptation

- [x] AC1 — Chacun de ces gestes, et l'encaissement depuis la carte du fil, relit l'historique une fois.

## Hors périmètre

- La révision d'un loyer, qui réécrit les échéances en attente : vue, non traitée.

## Notes d'implémentation

- L'émission des loyers manquants (TCK-3758) taisait la même clé ; l'entrée ne la citait pas.
- Ablation : les quatre gestes du bail rouges avant le correctif (0 relecture), la carte du fil verte, témoin.
