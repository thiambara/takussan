---
id: TCK-3240
title: "Le résumé du lundi et le bilan des travaux disent chaque montant dans sa devise"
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
tags: [api, front, bailleurs, devises, pistes]
---

## Objectif utilisateur

Le bailleur lit « 100 000 F et 1 000 € » au lieu de « 101 000 F », et une facture de 250 € n'est plus annoncée 250 F.

## Contexte

Réf : **P268.08** du fichier de pistes. Le résumé sommait toutes les devises sous la dernière par ordre alphabétique ; le bilan rendait « XOF » écrit en dur.

## Décision du porteur

validé — le résumé du lundi et le bilan des travaux lisent la devise sur les pièces et rendent un montant par devise ; dans le message, les montants se suivent dans la même variable (« 100 000 F et 1 000 € »), le gabarit ne change pas ; tests : devises mêlées, et facture seule en EUR → EUR

## Delta à produire

- [x] Résumé : un montant par devise, celle de l'agence d'abord, dans la même variable `money` (`NotificationRenderer::moneyByCurrency()`, clé `others`) ; le gabarit ne change pas.
- [x] `GET /api/owner/maintenance-summary` : `currency` lue sur les factures, `other_currencies` au total et par bien.
- [x] « Depuis janvier » montre les deux montants.

## Critères d'acceptation

- [x] AC1 — Résumé à deux devises : « 100 000 F CFA et 1 000,00 € » ; en anglais, « and ».
- [x] AC2 — Des euros seuls : le montant est en euros, sans « 0 F ».
- [x] AC3 — Bilan : une facture seule en EUR rend `currency: EUR` ; deux devises, deux montants.

## Hors périmètre

- Aucun changement de gabarit chez Meta.

## Notes d'implémentation

- Sans facture, ou avec plusieurs devises, `currency` du bilan est celle de l'agence ; quand toutes les factures sont dans une seule autre devise, c'est elle.
- Avant correctif : 3 rouges sur 3 côté API ; ablation de l'écran : 1 rouge.
