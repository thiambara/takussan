---
id: TCK-3476
title: "Suspendre ou retirer un agent se juge pareil par les deux portes"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#35-agentprofile-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, equipe, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

L'administrateur accorde « inviter », « suspendre » et « retirer » séparément, et chaque droit vaut ce qu'il dit.

## Contexte

Réf : **P290.03** du fichier de pistes, `validé`. Critère accordé : V2 (qui suspend et retire un collègue). `AgentProfilePolicy` jugeait « administrateur, ou `team.invite` » pour les deux gestes, sans regarder l'espace ouvert. ADR-0031, amendement du 2026-12-24, point 3, déjà écrit par la session.

## Décision du porteur

> `AgentProfilePolicy::suspend` juge `team.suspend` et `::delete` juge `team.remove`, dans l'espace ouvert, avec l'exception de l'administrateur principal d'`AgencyPolicy::removeMember` ; `team.suspend` suffit alors par les deux portes ; garde : un test joue les deux portes avec les mêmes rôles et compare les verdicts, autre espace compris ; spec : ADR-0031, écrite ou amendée par la session

## Contrat de données

- `PATCH /api/profiles/{p}/suspend` et `DELETE /api/profiles/{p}` : 403 sans `team.suspend`, respectivement `team.remove`, ou hors de l'espace de l'agence.
- `POST /api/agencies/{a}/team/{u}/suspend` et `/reactivate` : `team.suspend` suffit, sans `team.invite`.

## Delta à produire

- [x] `AgencyPolicy::suspendMember`, même forme que `removeMember`.
- [x] `AgentProfilePolicy::suspend` et `::delete` y délèguent, dans une agence qui a une équipe.
- [x] `SuspendTeamMemberRequest` délègue à la même règle.
- [x] Garde : `DeuxPortesDuRetraitTest`, dix acteurs ; `CapabilityEffectsTest` lit les deux méthodes.

## Critères d'acceptation

- [x] AC1 — Agent avec `team.invite` seul, et administrateur sans `team.suspend` ni `team.remove` : 403 aux trois gestes par les deux portes, profil inchangé.
- [x] AC2 — Agent avec `team.suspend` seul : suspend et réactive par les deux portes ; avec `team.remove` seul : retire par les deux portes.
- [x] AC3 — Administrateur de l'agence sous l'espace d'une autre : 403 par les deux portes.
- [x] AC4 — Administrateur principal : passe par les deux portes, même sans ces capacités et depuis un autre espace.

## Hors périmètre

- Retirer les deux routes `/api/profiles`, sans appelant dans le front : la décision les garde.
- Une agence individuelle : `/api/profiles` y refuse toujours, avant toute capacité.

## Notes d'implémentation

- L'exception de l'administrateur principal s'étend à la porte principale de la suspension, qui ne l'avait pas : sans cela, les deux portes ne rendraient pas le même verdict. Les gardes du service restent (soi-même, l'administrateur principal, un administrateur suspendu par un agent).
- Ablation : ancienne règle (`team.invite`) rendue à `/api/profiles`, 5 rouges sur 10 ; espace ouvert retiré de la suspension, 1 ; `team.suspend` retiré, 4 ; exception de l'''administrateur principal retirée, 2.
