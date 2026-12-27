---
id: TCK-3317
title: "Les avis d'invitation acceptée ou expirée vont à qui peut encore la renvoyer"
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
    - "docs/features.md#23-notifications"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [back, invitations, notifications, equipe, pistes]
---

## Objectif utilisateur

Quand un membre quitte l'agence, l'adresse des personnes qu'il avait invitées ne lui parvient plus, et l'agence apprend ce que
ses invitations deviennent.

## Contexte

Réf : **P275.01** du fichier de pistes. Les deux avis partaient à `invited_by` sans lire son appartenance. La demande de
nouveau lien, elle, suit déjà la bonne règle (TCK-2726).

## Décision du porteur

les avis d'invitation acceptée et expirée vont aux destinataires d'`InvitationRenewalRequests::recipients()` : l'émetteur s'il peut encore renvoyer l'invitation, sinon le personnel qui le peut ; jamais à un membre suspendu ou retiré ; tests : émetteur actif, suspendu, retiré × acceptée, expirée

## Delta à produire

- [x] `InvitationRenewalRequests::recipients()` devient publique : une seule règle pour les trois avis.
- [x] `InvitationService::expire()` et `finalizeAccept()` la servent.
- [x] Tests : `InvitationRenewalRecipientsTest`.

## Critères d'acceptation

- [x] AC1 — Émetteur actif : lui seul est prévenu, acceptée ou expirée.
- [x] AC2 — Émetteur suspendu ou retiré : il ne reçoit rien ; l'administrateur en place reçoit l'avis ; l'agent sans
  `team.invite` non.
- [x] AC3 — L'agent qui a invité son client garde l'avis d'acceptation.

## Hors périmètre

- Le texte des avis, qui dit « votre invitation » à qui la reçoit à la place de l'émetteur : un texte neuf se décide.

## Notes d'implémentation

- À l'acceptation, les destinataires se jugent avant toute écriture : après, un administrateur invité serait lui-même du
  personnel qui peut renvoyer, et recevrait l'avis de sa propre acceptation.
