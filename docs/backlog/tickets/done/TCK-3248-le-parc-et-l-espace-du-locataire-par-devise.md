---
id: TCK-3248
title: "Le parc de biens et l'espace du locataire rendent leurs impayés par devise"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [api, front, biens, locataire, devises, pistes]
---

## Objectif utilisateur

Deux loyers en retard, 50 000 F et 700 €, se lisent « 50 000 F + 700,00 € », jamais 50 700 F.

## Contexte

Réf : **P268.10** du fichier de pistes. `rent_late_amount`, `overdue_amount` et `late_fees_outstanding_amount` sommaient toutes les devises, et les écrans les écrivaient en francs.

## Décision du porteur

validé — le parc de biens et l'espace du locataire rendent leurs impayés et leurs pénalités par devise, dans la forme de P268.06, rappel du menu « Mon espace » compris ; tests : deux baux en retard, XOF et EUR → deux montants, jamais leur somme

## Delta à produire

- [x] `GET /api/properties/portfolio-summary` : `rent_late_amount` dans la devise de l'agence active, `currency`, `other_currencies`.
- [x] `GET /api/dashboard/tenant` (`payments`) et `GET /api/dashboard/me` : l'impayé et les pénalités par devise, même forme.
- [x] Tuile « En retard » du parc, carte de rappel et ligne « Loyer » de « Mon espace » : un montant par devise.

## Critères d'acceptation

- [x] AC1 — Deux baux en retard, XOF et EUR : deux montants, jamais leur somme ; les comptes couvrent les deux.
- [x] AC2 — Un impayé en euros seul se dit en euros.

## Hors périmètre

- Aucune conversion.

## Notes d'implémentation

- Le locataire a des baux chez plusieurs agences : aucune ne donne la devise de tête. C'est celle de la plateforme, ou celle de ce qui est dû quand rien n'est dû dans celle-là.
- Même nombre de requêtes qu'avant : les deux sommes sont groupées par devise.
- Avant correctif : 2 rouges côté API ; ablation du rappel : 2 rouges sur 2.
