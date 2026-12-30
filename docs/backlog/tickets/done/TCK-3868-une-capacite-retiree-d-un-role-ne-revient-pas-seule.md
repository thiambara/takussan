---
id: TCK-3868
title: "Une capacité retirée d'un rôle ne revient pas par l'enregistrement d'un autre administrateur"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#53-agencyrolecapability--tck-279"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, roles, concurrence, pistes]
---

## Objectif utilisateur

Un administrateur qui retire une capacité à un rôle la voit rester retirée, même si un collègue enregistre ce rôle depuis un écran ouvert avant.

## Contexte

Réf : **P330.07** du fichier de pistes. L'éditeur envoyait la liste entière des capacités ; la capacité retirée revenait, et le journal l'attribuait à celui qui ne l'avait pas touchée.

## Décision du porteur

> l'éditeur d'un rôle envoie les capacités ajoutées et retirées, et l'API les applique sous le verrou déjà pris ; une capacité retirée par un autre ne revient que si la personne la coche elle-même ; le contrôle d'octroi et le journal portent sur ces seules différences ; ni refus ni texte neuf ; tests : Y retire `team.invite`, X ajoute `properties.publish` depuis un écran ancien → `team.invite` reste retirée et le journal de X n'écrit que son ajout ; ajout d'une capacité qu'on ne tient pas → refusé comme aujourd'hui

## Contrat de données

- `PUT /api/agencies/{agency}/roles/{role}/capabilities` : `add_capabilities` et `remove_capabilities`, à la place de `capabilities`, qui garde son sens pour un autre appelant.
- 422 : `capabilities` avec l'une des deux autres clés ; une capacité ajoutée et retirée ; une capacité inconnue, ou réservée à la plateforme à l'ajout.
- Réponse, refus 403 et règle du dernier administrateur inchangés.

## Direction UX / Artistique

Aucun texte neuf. La matrice suit la relecture.

## Contraintes strictes (métier)

- Le contrôle d'octroi juge ce que la différence ajoute vraiment, lu sous le verrou du rôle.
- Le journal n'écrit que ce qui a changé ; rien si rien ne change.

## Delta à produire

- [x] `SyncCapabilitiesRequest`, `RoleController`, `AgencyRoleService::changeCapabilities()`.
- [x] `AgencyRoleEditor` : les gestes de la personne, posés sur la dernière lecture.
- [x] `ListesRemplaceesRecenseesTest` : la route passe des exceptions aux tests à deux lecteurs.

## Critères d'acceptation

- [x] AC1 — Y retire `team.invite`, X ajoute `properties.publish` depuis un écran ancien : `team.invite` reste retirée.
- [x] AC2 — Le journal de X n'écrit que son ajout.
- [x] AC3 — L'ajout d'une capacité qu'on ne tient pas se refuse comme avant.
- [x] AC4 — Cochée par la personne elle-même, la capacité revient.
- [x] AC5 — Retirer `team.assign_role` au dernier administrateur se refuse aussi par différence.

## Hors périmètre

- Le nom et la description du rôle : des champs simples, avec la ligne de P303.09.

## Notes d'implémentation

- Les capacités quittent `useSaisieRelue`, qui gardait la liste entière dès qu'une case était touchée. La ligne « La valeur enregistrée a changé » n'a donc plus d'objet pour elles : l'écran montre la liste à jour, plus les gestes de la personne (amendement d'ADR-0153).
- Un geste déjà enregistré s'oublie à la relecture. Gardé, il aurait recoché seul une capacité retirée plus tard par un autre.
- Une case cochée puis décochée ne compte pas comme un geste.
- Ablations : l'API qui oublie l'état du jour, 2 rouges ; la règle du dernier administrateur non jugée par différence, 2 rouges ; un geste gardé après la relecture, 1 rouge.
