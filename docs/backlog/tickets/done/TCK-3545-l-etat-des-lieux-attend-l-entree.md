---
id: TCK-3545
title: "Le rappel d'état des lieux et la file des entrées se comptent depuis l'entrée dans les lieux"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#50-tenantonboardingchecklist-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, front, baux, rappels, pistes]
---

## Objectif utilisateur

Un locataire n'est rappelé pour son état des lieux d'entrée, et l'agence n'est alertée, que sept jours après l'entrée dans les lieux.

## Contexte

Réf : **P299.07** du fichier de pistes, `validé`. Critère accordé : V7. Les sept jours partaient de la création de la liste d'entrée, donc de l'activation du bail. Un bail signé cinq semaines avant l'entrée était rappelé avant elle, et l'unique rappel manquait après.

## Décision du porteur (déléguée)

> les sept jours se comptent depuis le plus tardif de la création de la liste et de `start_date`, dans le rappel et dans `scopePending()` ensemble ; le « depuis quand » de `LeaseAttention` et de l'écran part de la même date ; un rappel déjà parti ne repart pas ; la règle de l'état des lieux contesté (`inventory_reopened`) ne change pas ; effet accepté : un bail signé longtemps avant l'entrée n'est plus signalé pour ce motif avant l'entrée, un loyer échu l'étant toujours par le motif des impayés ; tests : entrée dans cinq semaines → ni rappel ni « à traiter » avant sept jours après l'entrée, puis un rappel ; bail signé après son début → sept jours après la création de la liste ; `docs/models-spec.md` et `docs/features.md` corrigés par la session après la livraison

## Delta à produire

- [x] `TenantOnboardingChecklist::scopePending()` attend aussi sept jours après `leases.start_date`.
- [x] `tenant-onboarding:remind` lit `pending()` au lieu d'une copie de la règle.
- [x] `LeaseAttention` rend comme « depuis » le plus tardif de la création de la liste et de `start_date`.
- [x] Liste des baux : le repli de « En attente du locataire » prend le plus tardif de la signature et de l'entrée.
- [x] Tests : `TenantOnboardingChecklistTest`, `LeaseOnboardingPendingFilterTest`, `LeaseAttentionQueueTest`, `liste-des-baux.tck-2644.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Bail signé cinq semaines avant l'entrée : ni rappel, ni file, ni filtre, ni motif « à traiter » avant le septième jour après l'entrée ; puis un seul rappel.
- [x] AC2 — Bail signé après son début : rappel sept jours après la création de la liste, comme avant.
- [x] AC3 — Le « depuis » du motif et de l'écran est la date qui fait courir le délai.

## Hors périmètre

- `docs/features.md` et `docs/models-spec.md` disent encore « plus de 7 jours » depuis la création : la session les corrige après la livraison (décision du porteur).
- La règle de l'état des lieux contesté (`inventory_reopened`) ne change pas ; un rappel déjà parti ne repart pas.

## Notes d'implémentation

- Le `GREATEST` de `LeaseAttention` est DANS le `MIN` : dehors, il ignore le `NULL` d'un bail sans liste en attente et rend `start_date`, donc le motif à tous les baux.
- `start_date` est un jour : il se compare au jour du seuil, sans quoi le rappel glisserait au huitième jour.
- La fabrique de baux commence le jour même : quatre fixtures de rappel posent désormais une entrée d'il y a un mois. Aucune assertion n'a changé.
- Ablation : entrée ignorée → 3 rouges ; jour comparé à une heure près → 2 ; création ignorée → 1 ; « depuis » sur la seule création → 1 ; repli du front d'avant → 1.
