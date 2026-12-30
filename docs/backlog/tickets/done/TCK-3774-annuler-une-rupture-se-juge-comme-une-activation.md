---
id: TCK-3774
title: "Annuler une rupture se juge comme une activation"
status: done
phase: P1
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
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, preavis, pistes]
---

## Objectif utilisateur

Un contrat en préavis ne redevient pas actif quand un autre a pris sa place sur le bien.

## Contexte

Réf : **P326.03** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md) et [ADR-0148], dernier amendement (un seul bail en cours). `EarlyTerminationService::cancel()` reposait `active` sans prendre le verrou du bien ni appeler la garde de l'activation : deux ventes, ou deux baux, devenaient actifs ensemble.

## Décision du porteur

> annuler une rupture se juge comme une activation : verrou du bien pris avant celui du bail, puis `refuserUnSecond()`, refus 409 avant toute écriture ; `cancel_early_termination` est faux dans ce cas ; le message est propre à ce geste ; les contrats déjà actifs ensemble ne bougent pas ; tests : bien revendu, puis reloué, pendant le préavis → 409, contrat toujours `terminating` ; bien libre → accepté ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0148, écrite par la session

## Delta à produire

- [x] `cancel()` prend le verrou du bien, puis celui du bail, et juge la place avant toute écriture, avoir compris.
- [x] `BauxEnCours::placePrise()` porte la règle ; `refuserUnSecond()` et `refuserLeRetour()` la lisent, chacun avec son code.
- [x] Deux codes 409 propres au geste : `lease.notice_cancel_property_sold`, `lease.notice_cancel_property_leased`.
- [x] `abilities.cancel_early_termination` faux quand la place est prise.

## Critères d'acceptation

- [x] Bien revendu, ou reloué, pendant le préavis → 409, contrat toujours `terminating`, aucun avoir émis.
- [x] Bien redevenu libre → annulation acceptée.
- [x] Vente et location jugées par le même test.

## Hors périmètre

- Les contrats déjà actifs ensemble : ils ne bougent pas.

## Notes d'implémentation

- Conséquence assumée par la décision : l'indemnité facturée reste due quand l'annulation est refusée.
- Le code de l'activation (« Changez ses dates ») ne convenait pas à qui annule, d'où deux textes propres.
- L'ordre des verrous (bien, puis bail) est épinglé par le test.
- Ablations, une par une : le refus, l'offre du geste, le verrou → 2 rouges chacune.
