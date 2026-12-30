---
id: TCK-3339
title: "Les invitations d'équipe d'un membre suspendu ou retiré sont bloquées, reprises ou révoquées"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3225]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [api, web, invitations, equipe, securite, pistes]
---

## Objectif utilisateur

Un membre écarté ne fait plus entrer personne dans l'agence par une invitation envoyée d'avance, et l'agence décide de celles qu'il laisse ouvertes.

## Contexte

Réf : **P275.06** du fichier de pistes. `Invitation::estSuspendue()` ne lisait que le compte bloqué par la plateforme (TCK-3225). L'invitation d'un administrateur suspendu ou retiré de l'agence était rappelée en son nom, et s'acceptait. Critère accordé : V2.

## Décision du porteur

> émetteur suspendu dans l'agence : la règle de TCK-3225 s'étend à ses invitations d'équipe (ni rappel, ni aperçu, ni acceptation), et se lève à la réactivation ; membre retiré : le retrait montre ses invitations ouvertes, à reprendre au nom de celui qui retire ou à révoquer ; une invitation ni reprise ni révoquée reste bloquée, et l'agence peut encore la reprendre ; tests : suspendu, réactivé, retiré avec reprise, avec révocation, sans choix, et témoin actif

## Hypothèses (mode sans humain)

- « Invitation d'équipe » : rôle `agent` ou `agency_admin` (`AgentInvitationService::ALLOWED_ROLES`). Celles des bailleurs, prestataires et clients ne changent pas.
- « L'agence peut encore la reprendre » : « Relancer », ou un nouveau lien à partager, la reprend au nom de qui relance. Celle d'un membre suspendu reste refusée (409), comme TCK-3225.
- Reprendre, c'est émettre : `team.invite`, et `team.assign_role` pour un administrateur. Le choix n'est pas offert à qui n'a pas ces droits ; la reprise demandée quand même rend 403 et annule le retrait.
- La décision ne fixe pas les textes de l'écran : « Reprendre à mon nom », « Révoquer », « Ne rien décider : le lien reste bloqué… » sont de ce ticket.
- Un compte effacé a perdu ses profils : c'est un membre parti.

## Delta à produire

- [x] `Invitation::scopeSuspendue()` : émetteur bloqué, ou invitation d'équipe dont l'émetteur fut du personnel de l'agence et n'y a plus de profil actif. Lue par l'acceptation, l'aperçu, la demande de lien, le SMS différé et les rappels.
- [x] `InvitationService::reprendre()` et `peutReprendre()` ; événement `invitation_taken_over`, rangé dans `AuditFamilies`.
- [x] `App\Services\Agency\TracesDuPartant` : inventaire (`data.traces` de `GET …/portfolio`) et geste (`open_invitations` = `take_over` ou `revoke`), au retrait comme à la passation, dans leur transaction.
- [x] `HandoverWizard` et `ResteDuPartant` : le compte et le choix, aucun par défaut ; clés `agentCrm.handover.traces.*`, `emptyPortfolioTraces` et `invitation_taken_over` (texte français en `wo`).

## Critères d'acceptation

- [x] AC1 — Émetteur suspendu : aperçu et acceptation 410 `invitation.token_suspended`, aucun rappel, relance 409 ; réactivé : tout reprend.
- [x] AC2 — Retiré, reprise : émetteur changé, même lien, acceptation 200. Révocation : 410 `invitation.token_revoked`. Sans choix : bloquée, puis reprise par « Relancer ».
- [x] AC3 — Témoins : collègue actif, émetteur d'une autre agence, émetteur jamais membre — inchangés.

## Hors périmètre

- Les invitations de bailleur, de prestataire ou de client envoyées par un membre écarté : la décision ne vise que l'équipe.
- Le retrait par `AgentInvitationService::remove()`, qu'aucun écran n'appelle, ne porte pas le choix : les invitations y restent bloquées.

## Notes d'implémentation

- Rouge avant correctif : 7 cas sur 9 (les deux autres sont des témoins). Ablations : profil actif non exigé → 1 rouge ; profil supprimé ignoré → 2 ; balayage des rappels → 2 ; choix non envoyé par l'écran → 1.
- `emetteurParti()` lit les profils supprimés en douceur : sans eux, un émetteur retiré est indiscernable d'un opérateur de la plateforme, dont l'invitation doit vivre.
- `removeMember()` (front) prend désormais un objet, plus un booléen.
