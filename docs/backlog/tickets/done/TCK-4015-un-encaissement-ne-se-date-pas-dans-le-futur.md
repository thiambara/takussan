---
id: TCK-4015
title: "Un encaissement saisi à la main ne se date pas dans le futur"
status: done
phase: P1
family: full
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [api, front, paiements, baux, pistes]
---

## Objectif utilisateur

Un loyer ou un acompte encaissé entre dans les comptes du mois où il a été reçu, jamais dans ceux d'un mois à venir.

## Contexte

Réf : **P349.02** du fichier de pistes. Un loyer daté de 2027 était accepté et sortait du relevé de décembre 2026. Règle : ADR-0158, point 7.

## Décision du porteur

> ADR-0158, point 7 : `paid_at` est refusé après l'instant présent (`before_or_equal:now`) sur le règlement d'un loyer et sur la saisie d'un acompte, comme déjà sur la pénalité ; les deux calendriers, celui du bail et celui de la carte du fil, s'arrêtent au jour même ; aucune borne basse ; les dates déjà écrites ne changent pas ; tests : date de demain → 422 sur les trois gestes, jour grisé dans les deux calendriers ; aujourd'hui et une date passée → acceptées ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- `paid_at` après l'instant présent est refusé sur les trois gestes : loyer, pénalité, acompte.
- Aucune borne basse ; les dates déjà écrites ne changent pas.

## Delta à produire

- [x] `MarkPaidLeasePaymentRequest`, `StoreBookingPaymentRequest` : `before_or_equal:now`.
- [x] Un message lisible, commun aux trois requêtes (`validation.rules.encaissement_futur`) : la règle nue disait « égale à now ».
- [x] Les deux calendriers, dialogue du bail et carte du fil, s'arrêtent au jour même.

## Critères d'acceptation

- [x] AC1 — Date de demain → 422 sur les trois gestes, rien n'est écrit.
- [x] AC2 — Le jour même, une date passée et 1970 → acceptées.
- [x] AC3 — Le lendemain est grisé dans les deux calendriers, le jour même non.

## Hors périmètre

- La date de l'acompte dans sa feuille : P349.08.

## Notes d'implémentation

- Ablation : API sans la règle → loyer et acompte rouges (la pénalité l'avait déjà, son message seul rougit) ; `max` retiré des deux calendriers → 2 rouges.
