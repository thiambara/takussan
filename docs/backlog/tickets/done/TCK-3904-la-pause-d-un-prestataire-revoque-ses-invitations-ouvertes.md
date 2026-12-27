---
id: TCK-3904
title: "La pause d'un prestataire révoque les invitations que l'agence lui avait envoyées avant"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#39-serviceprovideragencycollaboration-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-334--écritures-dapi-qui-reposent-un-état-actif-sans-lire-celui-quelles-remplacent"
tags: [api, service-providers, invitations, pistes]
---

## Objectif utilisateur

Une agence qui met un prestataire en pause le garde en pause : aucun lien d'avant ne le remet au travail.

## Contexte

Réf : **P334.02** du fichier de pistes. L'acceptation d'une invitation passait à `active` toute collaboration arrêtée, y compris une pause posée après l'envoi du lien. La ligne active gardait en plus `paused_by` et `paused_at`.

## Décision du porteur (déléguée)

> quand l'agence met un prestataire en pause, ses invitations en attente (`sent`) pour cette agence, et elles seules, sont révoquées dans la même transaction, par `InvitationService::revoke()` : le lien rend alors le refus déjà écrit « Cette invitation a été révoquée. » ; celles d'une autre agence ne changent pas ; une invitation envoyée ou renvoyée par l'agence après la pause rouvre la collaboration à l'acceptation, comme aujourd'hui, et cette réouverture retire `paused_by` et `paused_at` de `metadata` ; la pause verrouille dans l'ordre de l'acceptation (le profil, puis l'invitation) et relit la collaboration sous verrou ; aucun texte neuf ; tests : invitation, pause, acceptation → 410 et pause intacte ; invitation d'une autre agence → toujours acceptable ; pause, invitation, acceptation → `active` sans les deux clés

## Contraintes strictes (métier)

- Une pause ne se lève que par celui qui l'a posée (TCK-592).
- Les invitations d'une autre agence ne changent pas : un même profil peut être invité par plusieurs.
- Même ordre de verrous que l'acceptation : le profil, puis l'invitation.

## Delta à produire

- [x] `ServiceProviderCollaborationService::pause()` : verrou, relecture, révocation des invitations ouvertes de cette agence.
- [x] `InvitationService::revokeOpenForInvitable()` : bornée à une agence, au besoin.
- [x] Acceptation : l'invitation relue sous le verrou du profil ; une réouverture retire les deux clés de la pause.

## Critères d'acceptation

- [x] AC1 — Invitation, pause, acceptation → 410 `invitation.token_revoked`, pause intacte.
- [x] AC2 — Invitation d'une autre agence → toujours acceptable.
- [x] AC3 — Pause, invitation, acceptation → `active`, sans `paused_by` ni `paused_at`.

## Hors périmètre

- La reprise d'une collaboration que le prestataire a quittée (P334.03).

## Notes d'implémentation

- L'acceptation ne relisait pas le statut de l'invitation après avoir attendu le verrou du profil : révoquer dans la pause ne suffisait pas, une acceptation déjà partie rouvrait quand même. Un test rejoue cette course avec un modèle chargé avant la pause.
- Ablation : sans la révocation, 2 rouges ; sans la relecture ni le retrait des clés, 2 rouges.
