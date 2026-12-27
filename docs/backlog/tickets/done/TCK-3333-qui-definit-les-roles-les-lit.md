---
id: TCK-3333
title: "Qui définit les rôles de l'agence les lit, sans pouvoir les attribuer"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-279, TCK-1274, TCK-3303]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
tags: [api, web, autorisation, roles, pistes]
---

## Objectif utilisateur

Un membre à qui l'agence confie la définition des rôles ouvre la page des rôles et s'en sert.

## Contexte

Réf : **P273.06** du fichier de pistes. La lecture exigeait `team.assign_role`, page comprise : les trois capacités `roles.*` données sans elle ne servaient à rien à l'écran. Critère accordé : V2.

## Décision du porteur

> la lecture des rôles s'ouvre à qui tient `team.assign_role` ou l'une des capacités `roles.*` de l'agence, page `/app/agency/roles` et entrée de menu comprises ; chaque geste garde sa propre capacité ; tests : `roles.edit_custom` seul → liste, fiche et modification 200, attribution 403 ; membre sans aucune → 403 ; spec : ADR-0031, amendée par la session

## Hypothèses (mode sans humain)

- Qui porte quel rôle (`role-assignments`, et `with_role_assignments` de la liste des membres) n'est pas la lecture des rôles : elle reste sous `team.assign_role`.
- La section des délégations de la même page se lit avec `team.delegate_role` : elle ne se rend pas à qui ne l'a pas, au lieu d'afficher son erreur 403.
- L'attribution refusée rend 404 et non 403 : c'est la réponse d'avant, qui ne dit pas si le profil existe (`AgencyAndRoleExistenceOracleTest`). Elle ne change pas.

## Delta à produire

- [x] `AgencyRolePolicy::viewAny` et `view` : une des quatre capacités suffit.
- [x] `ListAgencyRoleAssignmentsRequest`, `UserAdminController` : `assign` au lieu de `viewAny`.
- [x] `PAGES_ADMIN` : `capacite` accepte une liste ; la page et son entrée de menu suivent la policy.
- [x] Page des rôles : la section des délégations suit `team.delegate_role`.
- [x] Garde `check-notification-target-audience.mjs` : sa ligne `role_delegations` suit la page (décision 116 du porteur, 2026-12-24 ; V9).
- [x] `CapabilityEffects` : `roles.edit_custom` et `roles.delete_custom` ne demandent plus `team.assign_role` (P291.08).
- [x] Tests : `CapabilityEffectsTest`, `AgencyRoleControllerTest`, `GesteEtFicheParityTest`, `pages-admin.test.ts`, `roles/__tests__/page.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Avec `roles.edit_custom` seule : liste, fiche et modification 200 ; création et suppression 403 ; attribution refusée. De même pour chacune des autres, avec son seul geste.
- [x] AC2 — Sans aucune des quatre : liste et fiche 403.
- [x] AC3 — La page et l'entrée de menu s'ouvrent avec une seule des quatre, à l'admin comme au rôle personnalisé d'agent.

## Hors périmètre

- Les gestes de l'écran : ils suivaient déjà chacun leur capacité.

## Notes d'implémentation

- Rouge avant correctif : 3 des 5 cas (créer, modifier, supprimer seules) sur la liste, 403.
- Ablations : `role-assignments` rendu à `viewAny` → 3 rouges ; liste front réduite à `team.assign_role` → 4 rouges ; section des délégations toujours rendue → 1 rouge.
- Trois exceptions de `GesteEtFicheParityTest` citaient cette Réf : retirées. L'admin sans `team.assign_role` y reste joué, et garde l'accord.
- Écrit par l'implémenteur (2d4094245), annulé dans #1932 faute de pouvoir toucher la garde, repris par la session.
