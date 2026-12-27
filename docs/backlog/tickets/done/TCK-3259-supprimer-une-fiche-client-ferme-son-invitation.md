---
id: TCK-3259
title: "Supprimer une fiche client ferme son invitation à créer un compte"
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
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
tags: [back, crm, invitations, pistes]
---

## Objectif utilisateur

Une personne dont la fiche est supprimée ne reçoit plus de rappel, et n'arrive pas au bout d'un formulaire qui la refuse.

## Contexte

Réf : **P271.01** du fichier de pistes. Seule l'acceptation regardait si la fiche existait (`finalizeAccept`, « elle vaut
révoquée », P15.01). L'invitation restait `sent` : le rappel de J+2 partait, le renvoi aussi, et l'aperçu rendait 200.

## Delta à produire

- [x] `InvitationService::revokeOpenForCustomer()`, appelé par `CustomerController::destroy()` dans sa transaction.
- [x] `Invitation::ficheDisparue()`, lu par `lookupActiveInvitation()`, `resend()`, `remindPending()`, la demande de nouveau
  lien et le SMS retenu pour la nuit.
- [x] Tests dans `InvitationDuLocataireTest`.

## Critères d'acceptation

- [x] AC1 — Fiche supprimée par la route : son invitation passe à `revoked`, avec la ligne de journal ; celle d'une autre
  fiche ne bouge pas.
- [x] AC2 — Invitation restée `sent` d'une fiche déjà supprimée : ni rappel, ni SMS du matin ; renvoi 422 ; aperçu et
  acceptation 410 `invitation.token_revoked`.
- [x] AC3 — Invitation expirée d'une fiche supprimée : renvoi 422, et personne n'est prié de la renvoyer.

## Hors périmètre

- Les cibles disparues des autres rôles : P271.04.
- `abilities.resend` reste une réponse de policy : l'écran juge déjà le statut, `revoked` depuis ce ticket.

## Notes d'implémentation

- La fiche est verrouillée avant l'invitation, comme à l'acceptation : l'ordre inverse s'interbloquerait.
- Sept ablations, une par lecteur et une sur le filtre de la fiche : sept rouges.
