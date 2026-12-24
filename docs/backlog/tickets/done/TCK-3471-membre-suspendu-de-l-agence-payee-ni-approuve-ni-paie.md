---
id: TCK-3471
title: "Un super-admin membre de l'agence payée, même suspendu, n'approuve ni ne paie son reversement"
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [back, plateforme, reversements, quatre-yeux, pistes]
---

## Objectif utilisateur

Le super-admin qui est aussi membre de l'agence payée laisse une autre personne décider, et lit pourquoi.

## Contexte

Réf : **P293.09** du fichier de pistes, `validé`. Critères accordés : V2 (un geste admis jusqu'ici est refusé) et V7 (texte neuf). ADR-0039 § 4 déjà amendé par la session.

## Décision du porteur

> un super-admin qui a un profil d'agent ou d'administrateur dans l'agence payée, actif ou suspendu, n'approuve ni ne marque payé son reversement, et le résumé ne le compte pas ; `isStaffAt` ne change pas ; motif à part, avec son code : « Vous êtes membre de cette agence : une autre personne doit le faire. » ; tests : profil actif et suspendu → 403 aux deux gestes, sans profil → 200 ; spec : ADR-0039 § 4, écrite ou amendée par la session

## Contrat de données

- `POST /api/admin/payouts/{payout}/approve` et `/mark-paid` : 403 `platform_payout.agency_member`, code neuf, pour un membre de l'agence. Le membre actif recevait `segregation.approve` ou `segregation.pay`. Le front affiche le message de l'API : rien à y changer.

## Delta à produire

- [x] `PlatformPayoutService::isMemberAt()`, employé par les deux gestes, le résumé et le choix des approbateurs à prévenir.
- [x] `errors.platform_payout.agency_member` en `fr`, `en`, et `wo` avec le texte français.
- [x] Tests : `PlatformPayoutSegregationTest`.

## Critères d'acceptation

- [x] AC1 — Administrateur ou agent, actif ou suspendu : 403 `platform_payout.agency_member` à l'approbation et au paiement.
- [x] AC2 — Le résumé `actionable_by_me` ne compte pas ce reversement pour lui.
- [x] AC3 — Sans profil dans l'agence : 200 aux deux gestes.

## Hors périmètre

- Les profils `inactive`, `draft` et `archived` : la décision nomme l'actif et le suspendu.

## Notes d'implémentation

- L'administrateur principal, et celui qui a tenu le geste précédent, gardent `segregation.*`, même s'ils ont aussi un profil : leur motif est celui que ce texte dit.
- Un membre suspendu n'est plus prévenu d'une clôture, et la console dit « personne d'autre ne peut approuver » s'il ne reste que lui : les deux passent par la même règle.
- Ablations, chacune remise : administrateur suspendu admis → 1 rouge ; agent suspendu admis → 1 ; refus du membre retiré → 5 sur 10.
