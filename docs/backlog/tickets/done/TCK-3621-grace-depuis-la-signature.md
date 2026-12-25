---
id: TCK-3621
title: "La grâce d'un loyer déjà échu court depuis la signature du bail"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, baux, penalites, pistes]
---

## Objectif utilisateur

Un locataire dont le bail est signé après son début a le délai de grâce de son contrat pour régler les loyers déjà échus.

## Contexte

Réf : **P299.01** du fichier de pistes, `validé` par le porteur. Critère accordé : V1. L'activation écrit les loyers depuis `start_date` ; la pénalité ne regardait que l'échéance, et tombait la nuit de la signature. Règle écrite : [ADR-0039](../../../adr/0039-les-sorties-d-argent.md), amendement du 2026-12-25, point 1.

## Décision du porteur

> le délai de grâce court depuis la plus tardive de l'échéance et de la signature du bail ; les pénalités déjà posées ne se retirent pas d'office ; tests : bail commencé il y a six mois et signé hier → aucune pénalité avant la fin de la grâce comptée d'hier, une ensuite ; échéance née avant son terme → inchangée ; spec : ADR-0039, écrite ou amendée par la session

## Delta à produire

- [x] `LateFeeCalculator` : la grâce part de la plus tardive de l'échéance et du jour de `signed_at`.
- [x] Le rendu d'une suspension d'agence part de la même date.
- [x] Tests : `ApplyLateFeesJobTest`.

## Critères d'acceptation

- [x] AC1 — Bail du 1er juin signé le 10 décembre, cinq jours de grâce : aucune pénalité jusqu'au 14 compris, puis une par loyer impayé le 15.
- [x] AC2 — Échéance née avant son terme : grâce inchangée.
- [x] AC3 — Suspension levée avant la signature : elle ne repousse pas la grâce.

## Hors périmètre

- Les pénalités déjà posées ne se retirent pas.
- Le motif « loyer en retard » de la file des baux (`LeaseAttention`) compte toujours sa grâce depuis l'échéance seule : il signale un loyer à encaisser, il ne pénalise pas.
- Les relances de loyer gardent leurs jalons, comptés depuis l'échéance.

## Notes d'implémentation

- La signature compte pour son jour, à minuit, comme une échéance : `TempsDeMaintenance::graceProlongee` attend une fin de grâce à minuit.
- Ablation, un rouge chacune : signature ignorée, suspension comptée depuis l'échéance.
