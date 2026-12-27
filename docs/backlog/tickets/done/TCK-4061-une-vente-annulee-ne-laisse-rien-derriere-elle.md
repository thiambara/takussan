---
id: TCK-4061
title: "Une vente annulée ne laisse rien derrière elle"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md"
  adr:
    - "docs/adr/0174-l-argent-d-une-vente-se-suit-par-parts-recues.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-361--vente-signée-puis-annulée"
tags: [api, front, ventes, commissions, pistes]
---

## Objectif utilisateur

Quand une vente signée est annulée, l'agence ne doit plus de commission dessus, voit que le bien est resté « Vendu », et rend à l'acheteur ce qu'il a versé.

## Contexte

Réf : **P361.01**, **P361.02**, **P361.03** du fichier de pistes. L'annulation fermait le contrat seulement : commission à payer, bien « Vendu » et hors ligne, acompte appelé « caution ».

## Décision du porteur (déléguée)

> Les commissions s'annulent quand l'annulation prend effet, pas quand elle est demandée.
>
> Le bien n'est pas remis en ligne tout seul : la fiche le signale et y mène.

## Contraintes strictes (métier)

- Une commission déjà payée ne s'annule pas toute seule.
- Aucun bien ne change de statut tout seul.

## Delta à produire

- [x] `CommissionCancelReason::SaleCancelled` et `CommissionLedgerService::cancelForCancelledSale()`, appelé par `EarlyTerminationService::confirm()`.
- [x] Capacité `relist_property` et encart `BienResteVendu` sur la fiche.
- [x] Bandeau, dialogue et geste de restitution au vocabulaire de la vente ; muets quand rien n'a été versé.

## Critères d'acceptation

- [x] AC1 — Vente annulée → lignes dues annulées avec le motif, ligne payée inchangée ; location résiliée → rien ne change.
- [x] AC2 — Vente annulée, bien « Vendu » → signalé à qui gère le bien, pas si une autre vente est active.
- [x] AC3 — Vente annulée sans versement → aucun bandeau de restitution.

## Hors périmètre

- Les offres et les visites closes à la signature ne se rouvrent pas.
