---
id: TCK-3770
title: "Une vente signée n'émet que l'échéance de son acompte"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: [TCK-3782]
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, echeancier, pistes]
---

## Objectif utilisateur

L'acheteur et le vendeur ne lisent plus de loyers à 0 F sur une vente.

## Contexte

Réf : **P326.01** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). L'échéancier ne lisait que le statut du contrat : une vente recevait douze loyers à 0 F.

## Décision du porteur

> à livrer en premier de l'angle : une vente n'émet aucun loyer, l'échéance de l'acompte est gardée, dans `scheduleUnderLock()` et `echeancierGenerable()` ensemble ; une migration annule, sans les supprimer, les échéances `rent` à 0 F encore ouvertes des ventes ; tests : vente activée → l'acompte seul s'il est prévu ; migration → les lignes à 0 F ouvertes des ventes annulées, aucune autre touchée ; location inchangée ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `LeaseService::scheduleUnderLock()` : une vente en vigueur n'écrit que l'échéance `deposit`.
- [x] `GestesDuBail::echeancierGenerable()` et `cautionAEmettre()` : sur une vente, le geste n'est offert que si l'échéance de l'acompte manque.
- [x] Migration `2026_12_25_377000_cancel_zero_rent_dues_of_sales`.

## Critères d'acceptation

- [x] Vente activée sans acompte → aucune échéance ; avec acompte → lui seul, même avec un loyer, des charges ou une fin sur la ligne.
- [x] Migration : loyers à 0 F ouverts des ventes annulés ; ligne payée, ligne avec un montant, acompte et location inchangés.
- [x] Location inchangée.

## Hors périmètre

- Les loyers d'un montant non nul posés sur une vente (saisie ancienne d'un `monthly_rent`) : la décision ne vise que les lignes à 0 F.
- ADR et specs : écrits par la session.

## Notes d'implémentation

- Sur une vente sans rien à émettre, la génération à la main rend `lease.schedule_exists` : « seul un bail actif… » y serait faux.
- Ablations : la branche vente du service → 2 rouges ; la règle du geste → 2 rouges ; `type = 'sale'`, puis `amount = 0`, retirés de la migration → 1 rouge chacun.
