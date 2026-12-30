---
id: TCK-3102
title: "Entrer ou revenir dans un fil suit une seule règle, pour le groupe, la salle et le prospect"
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
tags: [api, messagerie, pistes]
---

## Objectif

Un arrivant de groupe ne trouve pas l'historique compté non lu, et un membre qui revient repart à
neuf, par une règle écrite une seule fois.

## Contexte

Réf : **P252.05** du fichier de pistes, `validé` (V7).

Trois chemins (ajout au groupe, synchronisation d'une salle, transmission d'un fil de prospect)
remettaient chacun leurs propres colonnes à zéro. Aucun ne levait le rappel ni « Traité ».

## Décision du porteur

validé — un arrivant de groupe voit l'historique, déjà marqué lu à son arrivée ; un membre qui revient, dans un groupe ou une salle, repart à neuf : `last_read_at` à l'heure du retour, et rappel, « Traité », sourdine et archivage levés ; un fil de prospect transmis reste non lu pour qui le reprend, avec les mêmes quatre états levés ; une seule méthode porte la règle pour les trois chemins

## Delta à produire

- [x] `EntreeDansLeFil::entrer`, appelée par `GroupConversationService::addParticipants`,
  `SallesDuFil::synchroniser` et `PropertyConversationResolver::transmitLocked`.
- [x] `EntreeDansLeFilTest`.

## Critères d'acceptation

- [x] AC1 — groupe : un arrivant a `unread_count` 0 et lit tout l'historique.
- [x] AC2 — groupe et salle : au retour, rien n'est non lu ; rappel, « Traité », sourdine et archivage
  sont levés.
- [x] AC3 — prospect : le fil transmis est non lu, pour un nouveau répondant comme pour un revenant,
  les quatre états levés.
- [x] AC4 — un participant déjà actif n'est pas touché.

## Hypothèses

- Le **nouveau** membre d'une salle garde l'historique non lu, comme aujourd'hui : la décision ne
  parle que de l'arrivant de groupe et du membre qui revient.

## Notes d'implémentation

- Avant correctif : 4 rouges sur 6.
- Ablations : le prospect marqué lu → 1 rouge ; l'arrivant de groupe non marqué → 1 ; les quatre états
  non levés → 3.
