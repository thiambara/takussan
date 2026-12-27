---
id: TCK-3552
title: "Les conditions générales et particulières d'un bail se lisent sur sa fiche"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: [TCK-3554]
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [back, front, baux, pistes]
---

## Objectif utilisateur

Celui qui ouvre la fiche d'un bail lit ses conditions, sans devoir télécharger le contrat PDF.

## Contexte

Réf : **P302.01** du fichier de pistes, `retenu · autonome` (A1). La fiche a une ligne « Conditions et clauses » (TCK-2645) que `LeaseResource` n'alimentait pas : ni `terms` ni `special_conditions` n'étaient émis.

## Delta à produire

- [x] `LeaseResource` émet `terms` et `special_conditions` au détail seul (`forViewer`).
- [x] `ressources-de-l-api.ts` les range parmi les clés du détail.
- [x] Tests : `LeaseContractTermsTest`, `LeaseDetail.dossier.tck-2912.test.tsx`.

## Critères d'acceptation

- [x] AC1 — `GET /api/leases/{id}` rend les deux textes à qui lit le bail, `null` quand le bail n'en a pas ; 403 à un tiers.
- [x] AC2 — La liste ne porte aucune des deux clés.
- [x] AC3 — La fiche déplie les deux textes, et n'a pas la ligne sans clauses.

## Hors périmètre

- Le récapitulatif du renouvellement : TCK-3554.

## Notes d'implémentation

- Aucun lecteur neuf : la fiche et le contrat PDF se jugent par la même règle (`LeasePolicy::view`).
- Ablation : sans les deux clés, les deux tests d'API rougissent. Le test de la fiche était vert d'avance : l'écran était juste, seule la réponse manquait.
- Une clé posée par `forViewer()` n'est pas atteinte par le recensement des dates : les deux sont inscrites dans `DateInventoryByValueTest::CLES_JAMAIS_ATTEINTES`.
