---
id: TCK-3194
title: "« Du / Au » borne l'encaissé par son paiement et le reste par son échéance"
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-258--finances-et-rapprochement"
tags: [api, finances, filtres, pistes]
---

## Objectif utilisateur

Qui filtre novembre lit ce qui a été payé en novembre et ce qui y était dû, rien d'autre.

## Contexte

Réf : **P258.06** du fichier de pistes, `validé` (V1). `date_from` et `date_to` testaient chacun « paiement OU début de
période » : une borne passait par une date, l'autre par l'autre.

## Décision du porteur

validé — « Du / Au » borne un paiement encaissé, même en partie, par sa date de paiement, et un paiement en attente ou en échec par son échéance ; les deux bornes portent sur la même date ; garde : le loyer de septembre payé en décembre reste hors de novembre, et l'échéance due le 5 novembre y entre

## Contraintes strictes (métier)

- `filter[paid_from]` / `filter[paid_to]` ne changent pas.
- Aucun cast `::date` sur un horodatage (`TimestampDayRangeTest`).

## Delta à produire

- [x] `PaymentHistory::applyPeriod()` : `paid`, `partially_paid`, `refunded` par `paid_at` ; tout autre statut par `due_date`.
- [x] Contrat de lecture (`docs/spatie-query-builder.md`) et commentaires du front.

## Critères d'acceptation

- [x] AC1 — Un loyer de septembre payé en décembre, en entier ou en partie, est hors de novembre et dans décembre.
- [x] AC2 — Une échéance d'octobre due le 5 novembre est dans novembre ; une échéance de novembre due le 5 décembre n'y est pas.
- [x] AC3 — Un acompte payé en décembre est hors de novembre.

## Hors périmètre

- Aucun changement d'écran : les libellés « Du » et « Au » restent.

## Notes d'implémentation

- Hypothèses, la décision ne les dit pas : `late` et `cancelled` se bornent par l'échéance ; sans échéance, le début de la
  période ; un statut encaissé sans `paid_at` (reprise) se borne aussi par l'échéance ; une réservation en attente, qui
  n'a pas d'échéance, par sa création.
- L'export du registre lit la même sélection : il suit.
- Les dus du locataire (`date_to` à six mois) se bornent désormais par l'échéance.
- Avant correctif : 4 tests rouges sur 10.
