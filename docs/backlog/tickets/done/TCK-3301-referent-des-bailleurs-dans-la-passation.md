---
id: TCK-3301
title: "Le référent d'un bailleur se compte et se passe avec le portefeuille du partant"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-2170, TCK-2909]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [back, front, crm, agency, owners, pistes]
---

## Objectif utilisateur

L'administrateur qui retire un agent voit les bailleurs dont il est le référent, et les confie à un
collègue dans la même passation, au lieu de l'apprendre bailleur par bailleur.

## Contexte

Réf : **P275.08** du fichier de pistes. `owner_profiles.referent_agent_id` (TCK-2909) n'est dans
aucune catégorie d'`AgentPortfolio` : le référent de trois bailleurs a un portefeuille à zéro, son
retrait passe sans choix, et les trois mandats le désignent encore.

## Décision du porteur (déléguée)

> une catégorie `owner_referents` entre dans la passation, dernière de `AgentPortfolio::TRANSFERABLE` : les profils de bailleur de l'agence, non supprimés et non `inactive`, dont `referent_agent_id` est le partant ; elle est comptée dans l'inventaire et dans le refus `agency_member.portfolio_not_empty`, et la passation écrit le repreneur comme référent, avec son entrée de journal `AgentHandover`, dont l'écran affiche « Bailleurs transmis à un autre agent » (`en` : « Landlords handed over to another agent ») ; `leave_unassigned` laisse la valeur en place, comme aujourd'hui ; l'avis envoyé aux administrateurs à la demande d'effacement d'un compte la compte aussi ; libellé `fr` : « Bailleurs dont il est le référent », `en` : « Landlords they are the lead contact for », texte français dans `wo` ; tests : portefeuille à 3, retrait refusé sans choix, passation qui réécrit les trois mandats, bailleur d'une autre agence et bailleur parti non comptés ; reste : les engagements ouverts dont le partant est porteur

## Reste à faire

> les engagements ouverts dont le partant est porteur

Non implémenté ici : l'ADR-0130 laisse le personnel trancher.

## Hypothèses (mode sans humain)

- Un profil `draft` (bailleur invité) ou `blocked` (suspendu) compte : la décision n'écarte que
  les profils supprimés et `inactive`.
- L'écriture est une écriture de masse, sans journal du modèle, comme `contact_leads` : la passation
  se journalise sous `AgentHandover`.
- Un avis d'effacement déjà stocké ne porte pas le nouveau compte : l'API le rend déjà à `0`
  (`NotificationRenderer::format()`), la cloche doit faire de même au lieu d'une erreur de format.

## Delta à produire

- [x] `AgentPortfolio` : catégorie `owner_referents`, dernière de `TRANSFERABLE`.
- [x] `AgentHandoverService::move()` : le repreneur devient référent.
- [x] `NotificationCode::AgencyMemberDeletionRequested` : paramètre `owner_referents`, textes `lang/` et front.
- [x] Front : `PortfolioCategory`, ordre de `HandoverWizard`, libellé de la catégorie, libellé du journal ; `wo` en français.
- [x] Front : un paramètre de nature `count` absent d'un avis stocké se rend `0`.
- [x] Tests : `AgentHandoverTest`, `EffacementAgentPortefeuilleAvisTest`, `HandoverWizard.test.tsx`, `NotificationRow.test.tsx`, `AuditTrail.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Référent de trois bailleurs de l'agence : l'inventaire rend `owner_referents: 3` ; un bailleur d'une autre agence, parti (`inactive`) ou supprimé ne compte pas.
- [x] AC2 — Le retrait sans choix est refusé (422 `agency_member.portfolio_not_empty`) ; avec `leave_unassigned`, il passe et les mandats restent en place.
- [x] AC3 — La passation réécrit les trois mandats, pas les autres, avec une entrée `AgentHandover` d'évènement `owner_referents`.
- [x] AC4 — L'avis d'effacement porte le compte, même quand il est la seule catégorie non vide ; un avis stocké avant se lit encore.
- [x] AC5 — L'assistant affiche « Bailleurs dont il est le référent » avec son compte ; le journal affiche « Bailleurs transmis à un autre agent ».

## Hors périmètre

- Les engagements ouverts (voir « Reste à faire »).
- `docs/features.md` § 1.12, qui énumère les catégories de la passation : à reporter par `/sync-specs`.

## Notes d'implémentation

- Ablations, une par une : catégorie retirée de `TRANSFERABLE` → 5 rouges ; filtre `inactive` retiré → 2 ;
  filtre d'agence retiré → 2 ; écriture du repreneur retirée → 1 ; paramètre d'avis retiré → 1 ; catégorie
  retirée de `CATEGORIES` (front) → 1 ; repli à `0` retiré → 1 ; libellé du journal retiré → 1.
- Piège : un paramètre ajouté à un code de notification manque aux lignes déjà stockées. `param_types`, dérivé
  du catalogue à la lecture, le déclare quand même : `valeursDeNotification` y lit les comptes absents. Sans
  cela, ICU lève et la cloche perd tout le corps de l'avis.
- La garde de `AuditTrail.test.tsx` qui relève les événements de l'API ne voit pas `->event($category)` :
  le libellé du journal a donc son propre cas.
