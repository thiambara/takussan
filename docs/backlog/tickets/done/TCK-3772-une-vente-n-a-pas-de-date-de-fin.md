---
id: TCK-3772
title: "Une vente n'expire pas et n'a pas de date de fin"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: [TCK-3784]
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, front, bail, vente, deploiement, pistes]
---

## Objectif utilisateur

Une vente signée le reste : son acompte n'est pas à rendre et son bien ne se revend pas parce qu'une date passe.

## Contexte

Réf : **P326.02** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). La tâche nocturne passait `expired` toute vente dont la fin était passée.

## Décision du porteur

> la tâche d'expiration écarte les ventes ; la création et la modification d'une vente ne demandent plus de date de fin et l'API la refuse ; aucune vente déjà `expired` n'est réécrite : une action de déploiement en demande la liste, à relire une par une ; tests : vente dont la fin est passée → toujours `active`, seconde vente refusée en 409, aucun acompte à restituer ; location inchangée ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `ExpireEndedLeasesJob` écarte les ventes.
- [x] `POST /api/leases` et `PATCH /api/leases/{lease}` : `end_date` refusée sur une vente (422, `errors.lease.sale_without_end_date`) ; `null` passe et retire une ancienne date.
- [x] La durée d'une candidature ne donne pas de fin à une vente.
- [x] Une ancienne date de fin ne ferme plus l'annulation de la vente.
- [x] Formulaire de création et « Modifier les termes » : plus de champ « Fin » sur une vente, et aucune date envoyée.
- [x] Action de déploiement : la liste des ventes déjà `expired`, à relire.

## Critères d'acceptation

- [x] Vente dont la fin est passée → toujours `active`, seconde vente refusée en 409, aucun acompte à restituer ni motif `deposit_to_refund`.
- [x] Création et modification : date de fin refusée sur une vente, admise sur une location.
- [x] Une location dont la fin est passée expire toujours.

## Hors périmètre

- Réécrire les ventes déjà `expired` ou les `end_date` déjà posées.
- Le renouvellement (P326.05), le contrat imprimé (P326.08), la fin à l'agenda et dans la file (P326.10).

## Notes d'implémentation

- Conséquence tirée de la décision : sans l'exception du préavis, une vente portant une ancienne fin passée restait `active` sans pouvoir être annulée, alors que l'annulation est le seul moyen de libérer le bien (ADR-0148).
- Le schéma du front ne compare plus la fin au début pour une vente : une date restée d'une saisie de location bloquait l'envoi sur un champ invisible.
- Ablations, une par une : la tâche, l'offre du préavis, sa demande, les deux refus, la candidature → 1 rouge chacune.
