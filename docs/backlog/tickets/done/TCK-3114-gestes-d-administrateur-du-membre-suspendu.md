---
id: TCK-3114
title: "Un agent suspendu ne fait plus aucun geste d'administrateur dans un groupe"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#19-conversationparticipant-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-252--fil-de-messagerie-et-temps-réel-face-à-un-participant-retiré-suspendu-ou-reconnecté"
tags: [api, autorisation, messagerie, pistes]
---

## Objectif

Un membre à qui `ConversationAccess::allows` refuse un fil n'y promeut, n'y retire et n'y renomme
plus rien, même s'il y garde le rôle d'administrateur.

## Contexte

Réf : **P252.02** du fichier de pistes, `retenu · autonome` (A1).

TCK-2023 (P191.03) a posé cette garde sur le seul `ConversationPolicy::addParticipant`. `promote`,
`rename` et la branche « retirer un autre » de `removeParticipant` ne jugeaient que le rôle et
`left_at`, que la suspension laisse tels quels.

## Delta à produire

- [x] `ConversationPolicy::isActiveAdmin` juge `ConversationAccess::allows` ; `addParticipant` en hérite.
- [x] Un cas dans `MembreSuspenduFilsDeContexteTest`.

## Critères d'acceptation

- [x] AC1 — agent suspendu, administrateur d'un groupe de bail : promouvoir, retirer un autre et
  renommer rendent 403, et rien ne change en base.
- [x] AC2 — réactivé, les trois gestes passent.

## Hors périmètre

- À qui passe le rôle quand le seul administrateur est suspendu : P252.03.

## Notes d'implémentation

- Avant correctif : `can('promote')` vrai pour l'agent suspendu (1 rouge).
- Ablation : la garde retirée d'`isActiveAdmin` → 2 rouges, ce test et celui de P191.03 ; remise → verts.
- Renuméroté le 2026-12-23 à la fusion de `pre-dev` : `TCK-3096` y était pris entre-temps par les suites de
  tests rapides. Les commits antérieurs à cette fusion citent encore `TCK-3096`.
