---
id: TCK-3100
title: "Le retrait ou la suspension du seul administrateur d'un groupe passe son rôle à quelqu'un d'autre"
status: done
phase: P1
family: back
estimate: M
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
tags: [api, agence, messagerie, pistes]
---

## Objectif

Le groupe d'une agence garde un administrateur quand celui qui l'administrait seul est retiré ou
suspendu, et le fil dit qu'il est parti.

## Contexte

Réf : **P252.03** du fichier de pistes, `validé` (V7).

`AgencyMemberRemovalService` posait `left_at` sur la participation sans passer par
`GroupConversationService` : ni relais du rôle, ni avis. La suspension laissait le rôle à une
personne qui ne lit plus le fil.

## Décision du porteur

validé — au retrait d'un membre de l'agence qui administrait seul un groupe, le rôle d'administrateur passe au plus ancien membre actif de l'agence présent dans le groupe, à défaut au bailleur, à défaut au plus ancien participant actif, et l'avis de départ existant (« X a quitté le groupe ») est écrit ; à la suspension du seul administrateur, le rôle passe de même, mais seulement à un collègue actif de l'agence présent dans le groupe : sans collègue, rien ne change

## Delta à produire

- [x] `RelaisDAdministrateur` : le départ d'un membre retiré, et le relais à la suspension, sous le
  verrou de la conversation.
- [x] `AgencyMemberRemovalService` : les groupes quittés passent par lui, et se verrouillent avant la
  ligne `users`.
- [x] `TeamMemberSuspensionService::suspend` l'appelle après le changement de statut.
- [x] `RelaisDAdministrateurDuGroupeTest`.

## Critères d'acceptation

- [x] AC1 — retiré : le rôle passe au plus ancien collègue actif du groupe, même arrivé après le
  bailleur et le locataire ; à défaut au bailleur ; à défaut au plus ancien participant.
- [x] AC2 — retiré : « X a quitté le groupe » est écrit une fois, et signalé (`message.created`).
- [x] AC3 — suspendu : le rôle passe à un collègue ; il reste participant ; sans collègue, rien ne
  change.
- [x] AC4 — un autre administrateur actif reste : aucun rôle ne bouge.

## Hypothèses

- « Plus ancien » se lit sur l'arrivée dans le groupe (`joined_at`), pour les collègues comme pour les
  participants.
- L'avis de départ s'écrit pour tout groupe que le retrait fait quitter, que le membre l'ait
  administré seul ou non : c'est le même départ.
- Un co-administrateur suspendu ne compte pas comme administrateur et n'hérite pas : il ne lit plus le
  fil (TCK-3114). Un compte bloqué non plus.
- À la suspension, le rôle est transmis, pas partagé : le suspendu redevient membre, et le reste à sa
  réactivation. Aucun avis n'est écrit : la décision n'en demande que pour le départ.
- Un suspendu qui lit encore le fil (partie au bail) garde son rôle : il peut toujours l'exercer.

## Hors périmètre

- L'effacement d'un compte (`AccountDeletionService`), qui n'a pas été relu.
- Les groupes sans bail ni bien de l'agence : le retrait ne les fait pas quitter.

## Notes d'implémentation

- Avant correctif : 5 rouges (aucun administrateur, aucun avis).
- Ablations : héritier retiré → 3 rouges ; avis retiré → 2 ; appel de la suspension retiré → 1 ;
  lecture du fil retirée de l'éligibilité → 1.
- Le verrou des groupes pris **avant** la ligne `users` n'est pas décoratif. Mesuré par une course à
  deux connexions (test temporaire, retiré), un envoi du membre pendant son retrait : `40P01 deadlock
  detected` sans lui, les deux passent avec lui. Un envoi verrouille la conversation puis son auteur,
  par les clés étrangères de `messages`.
