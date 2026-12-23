---
id: TCK-3209
title: "Les gestes d'un reversement se lisent sur l'API et exigent tous `payouts.create`"
status: done
phase: P1
family: payments
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, front, reversements, argent, autorisation, pistes]
---

## Objectif utilisateur

Le personnel voit, sur un reversement, les gestes qu'il peut faire maintenant, et seulement ceux-là.

## Contexte

Réf : **P257.11** du fichier de pistes.

L'écran combinait deux capacités, le statut et l'identité. L'API laissait l'émetteur agir sans `payouts.create`, et
annulait un reversement en échec ou en attente que la fiche n'offrait pas d'annuler.

## Décision du porteur

> tous les gestes du reversement (approuver, payer, annuler, marquer en échec) exigent `payouts.create`, émetteur compris, et les quatre yeux ne changent pas ; l'API rend ces aptitudes et l'écran les lit ; le geste retenu par les quatre yeux reste un bouton grisé avec sa phrase ; un reversement en échec s'annule, mais ne se marque pas en échec une seconde fois (422) ; test : aptitude égale au verdict du geste, sur chacun des sept statuts

## Contraintes strictes (métier)

- `payouts.approve` et les quatre yeux d'ADR-0039 § 4 restent exigés, en plus de `payouts.create`.
- L'écran ne recalcule aucun geste : sans `abilities`, aucun bouton.

## Delta à produire

- [x] `GestesDuReversement` : aptitudes, geste retenu par les quatre yeux, prédicats d'état relus par `PayoutService` sous verrou.
- [x] `PayoutPolicy` : plus d'exception pour l'émetteur ; `approve` exige aussi `payouts.create`.
- [x] `abilities` et `held_by_segregation` sur la fiche et les réponses de ses gestes ; en liste sur `include=abilities`.
- [x] `markFailed` refuse un reversement déjà en échec (`payout.cannot_fail`).
- [x] La fiche et la file « À approuver » lisent ces clés.

## Critères d'acceptation

- [x] AC1 — Pour neuf lecteurs et sept statuts, l'aptitude est vraie si et seulement si le geste rend 200.
- [x] AC2 — L'émetteur sans `payouts.create` lit son reversement ; ses quatre gestes rendent 403.
- [x] AC3 — Le geste retenu par les quatre yeux est grisé, avec sa phrase.
- [x] AC4 — Un reversement en échec s'annule depuis la fiche ; le marquer en échec rend 422.

## Notes d'implémentation

- Un membre qui n'a que `payouts.approve` n'approuve plus. Il n'ouvrait déjà pas la fiche (`ReversementsLisibles`) ;
  l'avis « à approuver » ne part donc plus vers lui.
- L'activation du seuil compte toujours les seuls détenteurs de `payouts.approve` : ADR-0039 l'écrit ainsi, c'est au
  porteur de le revoir.
- `abilities` ne juge ni le corps envoyé (référence, destination) ni une pièce remboursée depuis : l'écriture les refuse
  avec leur message.
- `InactiveProfileGrantsNothingTest` prenait pour témoin l'émetteur sans la capacité : il prend un agent qui la tient.
- Huit ablations, au moins un rouge chacune. L'une est d'abord restée verte (approuver sans `payouts.create`, puisque
  l'aptitude lit la même policy) : un test dédié la garde.
