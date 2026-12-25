---
id: TCK-3615
title: "Aucun signal d'engagement chez une agence suspendue"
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
    - "docs/features.md#17-communication--messagerie"
  models: []
  adr:
    - "docs/adr/0130-l-engagement-est-un-objet-du-fil.md"
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, messagerie, engagements, suspension, pistes]
---

## Objectif utilisateur

Le porteur d'une promesse n'est pas relancé pour une réponse que la suspension refuse.

## Contexte

Réf : **P295.09** du fichier de pistes. ADR-0130, amendement du 2026-12-25 (§ 4).

## Décision du porteur

> aucun des quatre signaux d'engagement (rappel, retard, relances, « Tenu ? ») tant que l'agence est `suspended`, promesse de paiement d'un locataire comprise, sans poser de marque ; l'échéance est repoussée de la durée de la suspension comme en P295.03 ; à la levée, au plus un « en retard » et une question, puis les relances ; tests : agence suspendue → aucun événement ; levée → un seul de chaque ; spec : ADR-0130 § 4, écrite ou amendée par la session

## Contraintes strictes (métier)

- La date écrite par les personnes (`due_at`) ne change pas : seule l'échéance que lisent les signaux est repoussée.

## Delta à produire

- [x] `SignalDesEngagements` : candidats et jugement sous verrou écartent l'agence suspendue, et lisent l'échéance repoussée.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Suspendue : aucun des quatre événements, aucune marque.
- [x] AC2 — Levée : à l'échéance repoussée, un « en retard » et une question, puis les relances ; un rappel perdu part avant elle.
- [x] AC3 — Une autre agence, ou un engagement sans agence, inchangés.

## Reste à faire

- La carte de l'engagement, la file « Retard » et la fiabilité lisent encore l'échéance écrite : elles disent « en retard » avant le signal.

## Notes d'implémentation

- Le rappel se présélectionne aussi parmi les échéances déjà passées des agences dont une suspension a été levée : repoussées, elles peuvent être à venir.
- « Noté plus de 24 h avant l'échéance » se juge sur la date écrite : la suspension ne fait pas naître un rappel qu'un engagement trop court n'aurait jamais eu.
- `overdue_at`, l'historique du retard, prend l'échéance repoussée.
- Ablation : sans le correctif, les 2 tests neufs sont rouges ; avec, 32 verts sur les quatre classes jouées.
