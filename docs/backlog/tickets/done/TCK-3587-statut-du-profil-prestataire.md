---
id: TCK-3587
title: "`GET /api/me/profiles` rend le statut du profil prestataire"
status: done
phase: P1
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
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [api, onboarding, service-provider, pistes]
---

## Objectif utilisateur

Un prestataire déjà en poste ailleurs voit « Bienvenue chez… » et la note de ses autres agences, et son sommaire compte ses espaces.

## Contexte

Réf : **P305.02** du fichier de pistes. `ProfileResource::statusValue()` rendait `null` pour le seul prestataire. La page de l'assistant, sa note (TCK-2946), son panneau (TCK-262) et le sommaire du profil décident sur `active`.

## Delta à produire

- [x] `ProfileResource` : le prestataire rend `status` comme les trois autres profils.
- [x] Test : `ProfilesEndpointTest::test_chaque_type_de_profil_rend_son_statut`.

## Critères d'acceptation

- [x] `GET /api/me/profiles` rend un statut non nul pour chacun des quatre types.
- [x] `PATCH /api/me/active-profile` aussi.

## Hors périmètre

- La page et le sommaire : ils lisent déjà `active`, leurs tests aussi.

## Notes d'implémentation

- Ablation : `null` remis pour le prestataire → le test rougit (relevé avant correctif).
- Aucun changement au front : `page.tck-2613.test.tsx` couvre déjà le panneau et la note avec `status: 'active'`, la valeur que l'API rend désormais.
