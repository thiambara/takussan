---
id: TCK-3736
title: "L'invitation d'un bailleur dans une agence fermée sans personnel attend sa réouverture"
status: done
phase: P1
family: bug
estimate: XS
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3730, TCK-3609]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#48-invitation-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, invitation, agency, pistes]
---

## Objectif utilisateur

Personne n'entre comme bailleur dans une agence où nul ne pourra publier son bien.

## Contexte

Réf : **P318.08** du fichier de pistes. `Invitation::scopeSuspendue` ne regardait que l'émetteur bloqué ou écarté et l'agence `suspended`. Une agence `inactive` laissait accepter l'invitation, présentée comme venant d'une agence vérifiée.

## Décision du porteur

> les invitations d'une agence `inactive` sans aucun personnel actif sont en pause, comme pour une suspension : ni rappel ni acceptation, refus 410 `invitation.token_suspended`, rien d'écrit sur l'invitation ; le lien remarche si l'agence rouvre à temps ; les invitations d'équipe en sont exclues ; tests : invitation de bailleur → 410, puis acceptée après réouverture ; invitation d'équipe envoyée par la plateforme → acceptée ; spec : ADR-0048, amendée par la session

## Contrat de données

410 `invitation.token_suspended` à l'aperçu, à l'acceptation et à la demande d'un nouveau lien. Aucun rappel. Rien n'est écrit sur l'invitation.

## Contraintes strictes (métier)

- Une invitation d'équipe (`agent`, `agency_admin`) passe : elle rend du personnel à l'agence.
- Une agence `inactive` qui garde du personnel ne change pas.
- Une invitation révoquée ou acceptée garde son propre refus.

## Delta à produire

- [x] `PresenceDansLAgence::fermeesSansPersonnel()` : la règle de TCK-3730, sur une requête ; `fermeeSansPersonnel()` la lit.
- [x] `Invitation::scopeAgenceFermee()`, lue par `scopeSuspendue()`, donc par les rappels, la relance et le SMS différé.
- [x] `InvitationService::lookupActiveInvitation()` : le refus passe avant l'échéance, comme pour une suspension.
- [x] Test : `InvitationDUneAgenceFermeeTest`.

## Critères d'acceptation

- [x] AC1 — Invitation de bailleur, agence fermée : 410 partout, ligne inchangée ; acceptée après réouverture.
- [x] AC2 — Échue pendant la fermeture : la demande d'un nouveau lien est refusée sans consommer sa borne.
- [x] AC3 — Invitation d'équipe envoyée par la plateforme : acceptée.
- [x] AC4 — Agence `inactive` avec du personnel : bailleur accepté.

## Hors périmètre

- Révoquer les invitations à la fermeture : la décision est la pause.

## Notes d'implémentation

- La pause couvre aussi l'invitation d'un locataire ou d'un prestataire de l'agence : la décision n'excepte que l'équipe.
- Ablations : exclusion de l'équipe retirée → AC3 rouge ; refus avant l'échéance retiré → AC2 rouge.
