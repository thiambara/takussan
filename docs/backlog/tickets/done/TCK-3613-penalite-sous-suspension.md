---
id: TCK-3613
title: "Aucune pénalité sur un loyer que la suspension empêche de payer"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3611]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#15-transactions--paiements"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, baux, paiements, suspension, pistes]
---

## Objectif utilisateur

Le locataire ne paie pas une pénalité pour un loyer que l'agence suspendue ne pouvait pas encaisser.

## Contexte

Réf : **P295.02** du fichier de pistes. ADR-0048, amendement du 2026-12-25, point 1.

## Décision du porteur

> tant que l'agence est `suspended` et que l'échéance ne peut pas se payer en ligne, aucune pénalité n'est posée ; à la levée, le délai de grâce est repoussé de la durée réelle de la suspension, calculée au même endroit que les autres délais rendus (ADR-0147) ; un loyer payable en ligne garde ses règles ; l'encaissement par l'agence suspendue reste refusé ; une pénalité déjà posée ne se retire pas d'office ; tests : la séquence du constat → aucune pénalité restante ; paiement en ligne offert → pénalité inchangée ; agence active → inchangée ; spec : ADR-0048, écrite ou amendée par la session

## Contraintes strictes (métier)

- « Payable en ligne » se lit par la règle de l'initiation : `PaymentGatewayService::isPayable` et `availableProviders`.
- Une pénalité déjà posée reste.

## Delta à produire

- [x] `LateFeeCalculator::isApplicable` : échéance non payable en ligne, agence suspendue → faux ; levée → grâce repoussée.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — La séquence du constat (échu, suspendue, tâche, levée, encaissement) → loyer `paid`, aucune pénalité.
- [x] AC2 — Grâce repoussée de la durée de la suspension, puis pénalité au-delà.
- [x] AC3 — Paiement en ligne offert, ou agence active → pénalité inchangée.

## Hors périmètre

- L'encaissement par l'agence suspendue, toujours 423.
- Les relances « Loyer en retard », que la décision ne vise pas.

## Notes d'implémentation

- Les fournisseurs en ligne ne se cherchent que pour une échéance qui allait porter sa pénalité : la garde de date, sans requête, passe d'abord.
- La grâce repoussée passe ensuite par `TempsDeMaintenance::graceProlongee` : une fenêtre de maintenance sur le nouveau dernier soir compte aussi.
- `dansUnJourDeGraceRendu`, que lisent les relances, n'est pas touché : la décision ne parle que de la pénalité.
- Ablation : sans le correctif, 2 rouges sur 5 (les deux échéances non payables en ligne) ; avec, 42 verts sur les six classes jouées.
