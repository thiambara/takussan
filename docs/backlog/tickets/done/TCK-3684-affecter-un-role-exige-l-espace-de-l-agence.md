---
id: TCK-3684
title: "Affecter un rôle exige l'espace ouvert de l'agence du profil visé"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [api, securite, roles, second-facteur, pistes]
---

## Objectif utilisateur

Une agence qui impose le second facteur à son équipe est sûre qu'aucun rôle n'y change sans lui, même par un membre qui travaille aussi dans une autre agence.

## Contexte

Réf : **P317.01** du fichier de pistes. `PATCH /api/profiles/{p}/agency-role` n'a pas de `{agency}` : `RequireTwoFactor` y juge l'espace que l'appelant choisit par en-tête. Depuis une seconde agence qui n'impose rien, un compte sans second facteur changeait le rôle d'un membre de celle qui l'impose.

**Décision du porteur** : décision 233 du 2026-12-25, ADR-0031, dernier amendement, point 7.

## Contrat de données

- La route, son corps et ses réponses ne changent pas. Le refus est le 404 déjà rendu à qui ne peut pas affecter de rôle (TCK-1772).

## Contraintes strictes (métier)

- La règle porte sur l'espace, pas sur le second facteur : depuis l'autre espace, le geste est refusé même avec un second facteur.

## Delta à produire

- [x] `AgencyRolePolicy::assign` exige `BasePolicy::dansLEspaceDe`.
- [x] `AffectationDepuisUnAutreEspaceTest`.

## Critères d'acceptation

- [x] AC1 — Depuis l'espace d'une autre agence, sans second facteur : 404, rôle inchangé en base.
- [x] AC2 — De même avec un second facteur.
- [x] AC3 — Depuis l'espace de l'agence qui l'impose : 403 `two_factor_required`, puis accepté une fois le second facteur actif.
- [x] AC4 — Depuis l'espace d'une agence qui n'impose rien, pour un membre de celle-ci : accepté.

## Hors périmètre

- Une garde qui balaie toutes les actions d'`AGENCY_TWO_FACTOR` sans `{agency}`, proposée par la piste : la décision ne la retient pas.

## Notes d'implémentation

- Ablation : sans la condition, AC1 et AC2 rouges (« 404 attendu, 200 reçu »), AC3 et AC4 verts.
- Lu : `PUT /api/users/{u}/role` juge l'agence du profil actif, et `PUT /api/agencies/{a}/members/{u}/role` porte `{agency}`. Aucune des deux n'a ce défaut.
