---
id: TCK-3475
title: "La préparation d'un reversement rend les refus de personne de la création, et l'hôte ne se voit plus offrir le geste"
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
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#28-payout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [back, front, paiements, reversements, pistes]
---

## Objectif utilisateur

Personne ne lit un calcul de reversement qu'il ne pourra pas créer.

## Contexte

Réf : **P281.05** du fichier de pistes, `validé`. Critère accordé : V7 (bouton retiré à l'hôte, refus dès la préparation). ADR-0039 § 4 est déjà amendé par la session. La préparation rendait 200 là où la création refusait ensuite 403 ou 422.

## Décision du porteur

> (1) dans une agence individuelle, « Créer un reversement » n'est plus offert à l'hôte, ni sur « Paiements » (`PaymentsTabs`), ni sur « Argent » (`useGestesDeLArgent`) ; la liste, les factures et le paiement des prestataires y restent ; (2) la préparation rend les mêmes refus que la création, écrits une fois, avec leurs codes et textes existants (`segregation.prepare`, `payout.individual_third_party`) ; tests : tout refus de personne à la création l'est à la préparation, bouton absent pour l'hôte et présent en agence standard ; spec : ADR-0039 § 4, écrite ou amendée par la session

## Contrat de données

- `GET /api/payouts/preparation` : 422 `payout.individual_third_party` et 403 `segregation.prepare`, comme `POST /api/payouts`. Aucun code neuf.

## Delta à produire

- [x] `BeneficiaireDuReversement::verifierPour()` : les refus de personne, écrits une fois, lus par la préparation et la création.
- [x] `PaymentsTabs` et `useGestesDeLArgent` : pas de « Créer un reversement » pour l'hôte d'une agence `individual`.
- [x] Tests : `PayoutPreparationTest`, `PaymentsTabs.test.tsx`, `AdminFinancesTabs.capacites.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Tout refus de personne à la création l'est à la préparation, avec le même statut et le même code.
- [x] AC2 — Bouton absent pour l'hôte sur « Paiements » et sur « Argent », présent en agence standard.
- [x] AC3 — L'hôte garde les registres, les factures et le paiement de ses prestataires.

## Hors périmètre

- Un texte propre à l'admin aussi bailleur d'une agence standard : il lit le refus existant `segregation.prepare`.

## Notes d'implémentation

- L'hôte se lit par `useAccesAdmin()?.espaceIndividuel` ; hors du contexte d'administration, la valeur manque et le bouton reste offert, le serveur refusant.
- `CommissionPlateformeALaPreparationTest` et `ReversementApresLaPlateformeTest` préparaient, dans une agence `individual`, pour un tiers : ce que la règle refuse désormais. L'hôte y est maintenant l'admin de son agence, ce qu'il est en vrai.
- Ablations, chacune remise : appel retiré de la préparation → 4 rouges sur 12 ; `!hote` retiré de `PaymentsTabs` → 1 rouge ; de `gestes.tsx` → 1 rouge.
