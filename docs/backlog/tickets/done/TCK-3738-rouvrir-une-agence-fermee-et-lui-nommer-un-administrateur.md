---
id: TCK-3738
title: "La console rouvre une agence fermée et lui nomme un administrateur"
status: done
phase: P1
family: feature
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3736, TCK-3714]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
    - "docs/features.md#26-audit--traçabilité"
  models:
    - "docs/models-spec.md#48-invitation-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, front, agency, super-admin, kyc, audit, pistes]
---

## Objectif utilisateur

Une agence fermée par l'effacement de son administrateur se relève depuis la console, sans passer par une fausse suspension.

## Contexte

Réf : **P318.06** du fichier de pistes. L'ADR-0048 disait que l'agence se relève par `verify`, route retirée par TCK-3080. Il ne restait que suspendre puis réintégrer, qui avise les tiers d'une suspension. Et aucune route n'y nommait un administrateur. Le point 6 de l'amendement du 2026-12-25 décide de deux gestes.

## Décision du porteur

> deux gestes de console, au seul `super_admin`, avec motif et journal ; d'abord « Rouvrir l'agence », pour une agence `inactive` au dossier KYC encore vérifié, sans avis de suspension aux tiers ; ensuite, avec P313.02, « Nommer un administrateur », qui ne transmet pas le titre d'administrateur principal ; tests : agence fermée par effacement → rouverte puis administrateur nommé, `primary_admin_id` inchangé ; dossier non vérifié → refus ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0048, amendée par la session

## Contrat de données

`POST /api/admin/agencies/{agency}/reopen` `{reason}` → la fiche courte, `status: active`. Refus 422 : `agency.not_closed`, `agency.reopen_kyc_not_verified`. `POST /api/admin/agencies/{agency}/administrator` `{reason, user_id}` ou `{reason, email, first_name, last_name}` → `{outcome: named|invited, user_id}`. Refus 422 : `agency.not_active`, `agency.has_administrator`, `agency_member.not_in_agency` ; 403 `agency.individual_no_team`. La fiche porte `without_administrator`, pour le `super_admin` seul.

## Contraintes strictes (métier)

- Les deux gestes sont au seul `super_admin`, avec un motif journalisé.
- Rouvrir n'écrit ni la vérification ni le dossier, et n'avise personne.
- `primary_admin_id` n'est jamais écrit.
- Une personne du dehors n'entre dans l'équipe qu'en acceptant une invitation (ADR-0031).
- Textes en `fr` et `en` ; `wo` porte le texte français.

## Delta à produire

- [x] `AgencyModerationController::reopen()` et `administrator()`, leurs requêtes et leurs routes.
- [x] `App\Services\Admin\NominationDAdministrateur` : un membre par `ChangementDeRole`, une personne du dehors par `AgentInvitationService`.
- [x] Événements `super_admin_agency_reopened` et `super_admin_agency_admin_named` : journal, frise de l'agence, alertes, familles d'audit, libellés.
- [x] Front : « Rouvrir l'agence… » et « Nommer un administrateur… » dans le menu de la fiche (`agency-moderation.ts`, `NommerUnAdministrateur.tsx`) ; `ConfirmActionDialog` gagne `pret`.
- [x] Tests : `AgenceRouverteParLaConsoleTest`, `AlertRuleTest`, `agency-detail.fiche.tck-3084.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Agence fermée par effacement : rouverte, journalisée, aucun avis de suspension aux tiers, puis un membre nommé ; `primary_admin_id` inchangé.
- [x] AC2 — Dossier non vérifié, échu ou absent : refus, l'agence reste fermée.
- [x] AC3 — Agence suspendue ou active : le geste de réouverture est refusé.
- [x] AC4 — Personne du dehors : invitée, administrateur seulement après acceptation.
- [x] AC5 — Seul administrateur bloqué, agence active : un agent est nommé. Un administrateur joignable : refus.
- [x] AC6 — `support`, `viewer` et administrateur d'agence : 403. Sans motif : 422.
- [x] AC7 — La fiche de la console offre chaque geste quand il est possible, et lui seul.

## Hors périmètre

- L'obligation de succession opposée à un effacement demandé par la plateforme (P313.02).
- Transmettre le titre d'administrateur principal.
- Nommer un administrateur dans un espace individuel, qui n'a pas d'équipe.
- Aviser la personne nommée : le changement de rôle d'un membre n'envoie rien aujourd'hui.

## Notes d'implémentation

- Hypothèse : le geste ne sert que si aucun administrateur ne peut ouvrir de session. Sinon, c'est à l'administrateur en place de nommer. C'est la plus étroite des lectures, sur un droit entier donné à un compte.
- Hypothèse : un membre est nommé sur-le-champ, comme par le changement de rôle de l'équipe. Le dehors passe par l'invitation, faute d'un membre dans une agence vidée par l'effacement.
- `agency.kyc_not_verified` existait, sans appelant et avec un texte qui parle de vérifier l'agence : un code neuf dit le remède.
- Un profil suspendu ou en attente dans l'agence ne se nomme pas : la règle de `ChangementDeRole` (`user.role_member_not_active`) vaut ici aussi.
- Ablations : échéance du dossier retirée → AC2 rouge ; statut fermé non exigé → AC3 rouge ; appartenance non exigée → AC4 rouge ; administrateur en place non regardé → AC5 rouge.
