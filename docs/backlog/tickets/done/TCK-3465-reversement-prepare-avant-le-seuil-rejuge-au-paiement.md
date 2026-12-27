---
id: TCK-3465
title: "Un reversement préparé avant le seuil d'approbation est rejugé au paiement"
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
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [back, paiements, reversements, quatre-yeux, pistes]
---

## Objectif utilisateur

L'administrateur qui active ou abaisse le seuil d'approbation sait qu'aucun reversement déjà préparé au-dessus ne part d'une seule main.

## Contexte

Réf : **P283.04** du fichier de pistes, `validé`. Critères accordés : V1 (une règle de sortie d'argent) et V6 (ADR-0039 § 4, déjà amendé par la session). Le seuil n'était jugé qu'à la création.

## Décision du porteur

> au paiement, un reversement jamais approuvé est rejugé contre le seuil du moment : au-dessus, il passe `awaiting_approval`, le paiement est refusé avec son code existant et les approbateurs sont avertis ; un reversement déjà approuvé ne se rejuge pas ; tests : préparé sans seuil puis seuil activé ou abaissé → en attente, sous le seuil → payé, déjà approuvé → payé ; spec : ADR-0039 § 4, écrite ou amendée par la session

## Contrat de données

- `POST` de paiement d'un reversement : 422 `payout.awaiting_approval`, code existant, dans un cas de plus.
- `payouts.metadata.awaiting_approval_since` : posé quand le paiement remet le reversement à approuver. Aucune migration.

## Delta à produire

- [x] `PayoutApprovalRule::requiresApprovalNow()`.
- [x] `PayoutService::markProcessed()` : remise à approuver commitée, puis avis aux approbateurs et refus.
- [x] `payouts:remind-due` date l'attente de cette remise.
- [x] Tests : `PayoutApprovalTest`, `RemindDuePayoutsCommandTest`.

## Critères d'acceptation

- [x] AC1 — Préparé sans seuil, ou sous un seuil plus haut, puis seuil activé ou abaissé : paiement refusé, `awaiting_approval`, approbateurs avertis.
- [x] AC2 — Sous le seuil : payé.
- [x] AC3 — Déjà approuvé : payé.
- [x] AC4 — Un paiement refusé pour la personne qui le demande ne change pas le statut.
- [x] AC5 — Le rappel aux approbateurs part trois jours après la remise, pas le jour même.

## Hors périmètre

- Balayer les reversements préparés au moment où le seuil change : ils se jugent au paiement.

## Notes d'implémentation

- Le cumul du bénéficiaire (VERIF-594 M-1) se rejuge comme à la préparation : reversements antérieurs seulement, dans la fenêtre qui précède la création. Sinon, sous un seuil inchangé, deux reversements qui n'attendaient pas se bloqueraient l'un l'autre parce qu'on paie tard.
- La remise à approuver doit être commitée avant le refus : un `abort` dans la transaction l'annulerait.
- Ablations, chacune remise : rejugement retiré → 3 rouges ; approbation acquise ignorée → 4 ; cumul élargi aux reversements postérieurs → 1 ; fenêtre comptée depuis le paiement → 1 (test ajouté : l'ablation restait verte sans lui) ; date de remise ignorée par le rappel → 1.
