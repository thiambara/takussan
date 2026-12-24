---
id: TCK-3386
title: "La fiche d'un bailleur ne dit plus « Aucun bien confié » quand ses biens ne se lisent pas"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

L'administrateur d'agence qui ouvre la fiche d'un bailleur sait si ses biens manquent ou s'ils n'ont pas pu être lus, bailleur invité sans compte compris.

## Contexte

Réf : **P286.04** du fichier de pistes. Un échec de lecture devenait une liste vide : « Ses biens (7) » au-dessus d'« Aucun bien confié ». Le bailleur invité sans compte lisait la même phrase sans aucune panne : la page ne demandait pas ses biens, que `properties_count` compte depuis TCK-2906.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- L'état vide est réservé à une lecture réussie et vide (`docs/design-guidelines.md`).
- Les biens d'un bailleur sans compte se lisent par `filter[owner_profile_id]` (TCK-2905), la règle de `properties_count`.

## Delta à produire

- [x] La page passe `null` quand les biens n'ont pas pu être lus, et la carte dit l'échec (`EchecDuRendu`, TCK-3380).
- [x] Bailleur sans compte : lecture et « Voir dans Biens » par son profil.

## Critères d'acceptation

- [x] AC1 — Biens en 500 : une alerte et « Réessayer », jamais « Aucun bien confié », et « Voir dans Biens » reste.
- [x] AC2 — Aucun bien, lu : l'état vide.
- [x] AC3 — Bailleur sans compte : ses biens s'affichent, et le lien mène à la liste filtrée sur son profil.

## Hors périmètre

- Le bailleur qui a un compte garde `user_id`, dans la lecture comme dans le lien.

## Notes d'implémentation

- Ablation de la page et de la fiche : quatre cas rouges sur trente-trois.
