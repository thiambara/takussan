---
id: TCK-3723
title: "L'effacement d'un administrateur ne laisse pas l'agence à un compte bloqué"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3719]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, account, agency, pistes]
---

## Objectif utilisateur

Quand un administrateur efface son compte, l'agence revient à quelqu'un qui peut s'en occuper, ou la demande dit qu'il faut d'abord nommer un successeur.

## Contexte

Réf : **P313.03** du fichier de pistes. `ErasedAgencyAdmin::plan()` lisait le statut du profil du successeur, pas celui de son compte. La règle est écrite à l'ADR-0048, amendement du 2026-12-25, point 2.

## Décision du porteur

> avec P313.01, même définition d'un administrateur joignable : le titre d'administrateur principal va au plus ancien profil actif dont le compte peut ouvrir une session ; s'il n'y en a aucun et qu'il reste du personnel, c'est l'obligation de succession ; tests : autre administrateur bloqué → obligation ; deux autres, le plus ancien bloqué → le titre va au second ; spec : ADR-0048, amendée par la session

## Delta à produire

- [x] `ErasedAgencyAdmin` cherche le successeur dans `MembresJoignables` (TCK-3719).
- [x] Tests dans `EffacementAdminDAgenceTest`.

## Critères d'acceptation

- [x] AC1 — Autre administrateur bloqué, avec un agent : obligation `agency_admin_succession`, que le compte bloqué porte le titre ou non.
- [x] AC2 — Deux autres administrateurs, le plus ancien bloqué : le titre va au second, l'agence reste `active`.
- [x] AC3 — Autre administrateur bloqué pendant le délai de grâce : l'agence passe `inactive` à l'exécution, sans retarder l'effacement.

## Hors périmètre

- Ce qui compte comme personnel restant ne change pas : profil actif, compte bloqué compris.

## Notes d'implémentation

- Hypothèse : la décision et l'ADR ne redéfinissent que l'administrateur. S'il ne reste que des comptes bloqués, l'obligation tient donc ; le compte la lève en promouvant quelqu'un, ou en retirant le membre bloqué, après quoi l'agence ferme avec lui.
- Le rouge d'avant correctif vaut ablation : le correctif tient en une expression.
