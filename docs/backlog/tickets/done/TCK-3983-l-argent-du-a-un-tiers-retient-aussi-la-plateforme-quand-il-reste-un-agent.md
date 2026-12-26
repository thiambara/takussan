---
id: TCK-3983
title: "L'argent dû à un tiers retient aussi l'effacement par la plateforme quand il reste un agent dans l'agence"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, rgpd, account, payouts, pistes]
---

## Objectif utilisateur

L'opérateur apprend, avant d'effacer le seul administrateur d'une agence, à qui l'agence doit de l'argent, qu'il y reste un agent ou non.

## Contexte

Réf : **P345.06** du fichier de pistes. La plateforme n'est pas retenue par la succession, et l'agence ferme avec le compte ; la dette n'était cherchée que dans les agences sans personnel. L'amendement d'ADR-0048 du 2026-12-26 (point 4) est déjà écrit.

## Décision du porteur

> quand la plateforme efface, `argentDuAuxTiers` compte aussi les agences dont l'issue est la succession : l'argent dû à un tiers retient l'effacement, le tiers est nommé, et l'opérateur nomme d'abord un administrateur, geste déjà ouvert tant que l'agence est `active` ; sans dette, la succession ne retient toujours pas la plateforme ; amendement d'ADR-0048 ; tests : administrateur seul, puis administrateur et un agent → la même obligation ; administrateur nommé et joignable → aucune ; aucune dette → 202 comme aujourd'hui

## Contraintes strictes (métier)

- Sans dette, la succession ne retient toujours pas la plateforme.
- La demande de la personne garde son obligation de succession, sans la dette en plus.
- Seule une agence `active` compte : c'est la seule où un administrateur peut encore être nommé.

## Delta à produire

- [x] `ErasedAgencyAdmin::closing()` prend `$parLaPlateforme` : les agences en succession ferment aussi.
- [x] `AccountDeletionService::argentDuAuxTiers()` le transmet.

## Critères d'acceptation

- [x] AC1 — Administrateur seul, puis administrateur et un agent → la même obligation, le bailleur nommé.
- [x] AC2 — Administrateur nommé et joignable → aucune ; bloqué → l'obligation revient.
- [x] AC3 — Aucune dette → aucune obligation pour la plateforme.

## Hors périmètre

- `FermetureDemandee`, qui refuse les rendez-vous posés après la fermeture d'une agence, ne compte toujours pas l'agence en succession qu'un effacement décidé par la plateforme fermera.

## Notes d'implémentation

- Ablation : c'est l'état d'avant correctif, 1 rouge sur la comparaison des deux cas.
