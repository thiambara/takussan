---
id: TCK-3315
title: "Une invitation dont le profil invité est supprimé ne crée plus de compte"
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
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
tags: [back, invitations, equipe, pistes]
---

## Objectif utilisateur

Une personne invitée comme agent, puis retirée avant d'avoir accepté, ne se retrouve pas avec un compte rattaché à aucune agence.

## Contexte

Réf : **P271.04** du fichier de pistes, suite de P271.01 (TCK-3259). `DELETE /api/profiles/{agent_profile}` supprimait le
profil brouillon sans son invitation, et l'acceptation ne refusait une cible disparue qu'au locataire.

## Décision du porteur

supprimer un profil invité révoque son invitation dans la même transaction, et toute acceptation dont la cible attendue n'existe plus est refusée (410 `invitation.token_revoked`), sans compte créé ni avis à l'invitant, hors cooptation du super-admin, qui n'a pas de cible ; tests : chaque rôle à cible × cible supprimée → 410 et aucun compte, super-admin → 200

## Delta à produire

- [x] `InvitationService::revokeOpenForInvitable()` (ex-`revokeOpenForCustomer()`), appelé par
  `AgentInvitationService::remove()` dans sa transaction, le profil verrouillé d'abord.
- [x] `Invitation::cibleDisparue()` (ex-`ficheDisparue()`), pour toute invitation qui désigne une cible : aperçu,
  acceptation, renvoi, rappel, demande de nouveau lien, SMS retenu pour la nuit.
- [x] `finalizeAccept()` relit la cible sous verrou avant toute écriture de profil.
- [x] Tests : `CibleDInvitationDisparueTest`.

## Critères d'acceptation

- [x] AC1 — Chaque rôle à cible, cible supprimée : aperçu et acceptation 410 `invitation.token_revoked`, aucun compte, aucun
  avis à l'invitant, ni rappel ni renvoi.
- [x] AC2 — Cible supprimée entre la lecture du jeton et l'écriture : même refus, le compte est défait.
- [x] AC3 — Cooptation d'un super-admin : 200.
- [x] AC4 — Profil d'agent invité supprimé par la route : son invitation est `revoked`, journalisée ; celle d'un autre
  profil ne bouge pas.

## Hors périmètre

- Une invitation ancienne d'un rôle à cible, émise sans `invitable_type` avant TCK-455 : elle ne désigne aucune cible, donc
  aucune n'a disparu. Inchangée.

## Notes d'implémentation

- Seule la route de l'agent supprime un profil jamais accepté : ni bailleur ni prestataire n'ont de suppression. La garde de
  lecture les couvre quand même.
- Ablations rouges : garde du jeton (7), relecture sous verrou (6), révocation à la suppression (1), exception de la
  cooptation (1).
- Une cible n'a « disparu » que si l'invitation en désignait une : `invitable_type` **et** `invitable_id`. Un type sans
  identifiant n'est émis par aucun chemin du code, mais rien ne l'interdit en base ; le premier jet le refusait, et c'est
  `InvitationJugeeParTeamInviteTest` qui l'a dit.
