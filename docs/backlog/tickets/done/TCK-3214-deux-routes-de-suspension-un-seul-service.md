---
id: TCK-3214
title: "Les deux routes qui suspendent un agent coupent les mêmes jetons et opposent les mêmes refus"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
  adr:
    - "docs/adr/0004-profil-actif-resolu-par-middleware.md"
tags: [api, equipe, securite, pistes]
---

## Objectif utilisateur

L'administrateur qui suspend un agent obtient le même effet quelle que soit la route : l'agent sans autre agence n'a
plus de session, et personne ne s'écarte soi-même ni n'écarte l'administrateur principal.

## Contexte

Réf : **P262.09** du fichier de pistes, `validé` (V2). Les trois points d'écran de la piste sont faits (TCK-3168).

`PATCH /api/profiles/{id}/suspend` changeait le seul statut du profil : jetons gardés, soi-même et l'administrateur
principal acceptés, quand `team/{user}/suspend` coupe les uns et refuse les autres.

## Décision du porteur

validé — le reste de TCK-3168 : la route `PATCH /api/profiles/{id}/suspend` reste, mais passe par le même service que `team/{user}/suspend` : jetons coupés, et mêmes refus pour soi-même et pour l'administrateur principal ; test de parité entre les deux routes

## Contrat de données

- La réponse 200 de `PATCH` ne change pas de forme.
- Refus neufs sur cette route, ceux de l'autre : 422 `team.suspension_self`, `team.suspension_primary_admin`,
  `team.nothing_to_suspend`, `team.nothing_to_reactivate` ; 403 `team.admin_suspension_reserved`.

## Contraintes strictes (métier)

- Un profil sans compte (invitation en attente) garde le chemin d'avant : il n'a ni jeton ni adhésion à couper.

## Delta à produire

- [x] `AgentProfileController::suspend` passe par `TeamMemberSuspensionService`.
- [x] Tests de parité, joués sur les deux routes.

## Critères d'acceptation

- [x] AC1 — Agent d'une seule agence : plus aucun jeton, la même ligne de journal, et « rien à suspendre » la seconde fois.
- [x] AC2 — Agent de deux agences : ses jetons restent.
- [x] AC3 — Soi-même et l'administrateur principal : 422, aucun profil changé.
- [x] AC4 — La suspension d'un administrateur reste réservée aux administrateurs.

## Hypothèses

- « Le même service » suspend tous les profils du membre dans l'agence (agent, administrateur, bailleur), et non plus
  le seul profil d'agent.

## Hors périmètre

- Le droit exigé à l'entrée diffère encore : `team.invite` pour `PATCH`, `team.suspend` pour l'autre route.

## Notes d'implémentation

- Avant correctif, 3 rouges sur la route `PATCH` seule (jeton gardé, 200 au lieu de 422, 200 au lieu de 403) ; les
  mêmes cas passaient sur l'autre route.
