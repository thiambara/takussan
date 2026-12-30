---
id: TCK-3802
title: "Le dernier loyer montré à un bailleur invité dit sa devise"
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
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [back, front, invitations, devises, pistes]
---

## Objectif utilisateur

Un bailleur invité lit son dernier loyer dans la monnaie où il a été payé.

## Contexte

Réf : **P328.06** du fichier de pistes. `GET /api/me/profiles/{profile}/invite-summary` rendait `last_rent` sans sa devise, et le panneau « vous attend » l'écrivait en francs. TCK-084 : jamais de montant sans sa devise.

## Delta à produire

- [x] `InviteSummaryController::lastRent()` : lire et rendre `currency`.
- [x] Panneau de l'étape du numéro : la passer au format.
- [x] Tests : un loyer en euros, des deux côtés.

## Critères d'acceptation

- [x] AC1 — Un loyer de 1 000 € se lit « 1 000,00 € reçus le 5 nov. ».
- [x] AC2 — Un loyer en francs ne change pas.

## Hors périmètre

- Le reste du résumé d'invitation.

## Notes d'implémentation

- La devise est celle du loyer encaissé, non celle de l'agence.
- Ablation : les tests ont rougi des deux côtés sans le correctif (clé absente de l'API ; « 1 000 F » à l'écran).
