---
id: TCK-3098
title: "Deux administrateurs qui sortent d'un groupe en même temps ne le laissent plus sans administrateur"
status: done
phase: P2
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
tags: [api, concurrence, messagerie, pistes]
---

## Objectif

L'invariant « un groupe garde un administrateur actif » tient aussi quand deux gestes se croisent.

## Contexte

Réf : **P252.07** du fichier de pistes, `retenu · autonome` (A1).

`GroupConversationService::removeParticipant` et `setRole` comptaient les administrateurs restants
avant leur transaction, sans verrou. `addParticipants`, dans la même classe, verrouille la
conversation d'abord (TCK-1492).

## Delta à produire

- [x] `removeParticipant` et `setRole` : lecture du rôle, compte et écriture dans une transaction,
  sous le verrou de la conversation.
- [x] `DernierAdministrateurDuGroupeRaceTest`, à deux connexions PostgreSQL.

## Critères d'acceptation

- [x] AC1 — un administrateur quitte ; l'autre, au même moment, quitte aussi : le second est refusé
  (422) et reste administrateur.
- [x] AC2 — même chose si le second se rétrograde.
- [x] AC3 — les refus, le geste sans effet et les avis d'avant ne changent pas
  (`ParticipantManagementTest`, `SystemMessagesTest`).

## Hors périmètre

- Le retrait d'un membre de l'agence, qui pose `left_at` hors de ce service : P252.03.

## Notes d'implémentation

- Avant correctif : les deux cas laissaient 0 administrateur actif (2 rouges).
- Ablation : le compte laissé dans la transaction mais le verrou retiré → les deux cas rouges. Le
  compte seul ne suffit pas ; remis → verts.
