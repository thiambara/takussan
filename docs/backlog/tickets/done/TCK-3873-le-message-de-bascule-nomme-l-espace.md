---
id: TCK-3873
title: "Le message de bascule nomme l'espace sans agence par son rôle"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [front, profil, i18n, prestataire, pistes]
---

## Objectif utilisateur

Le prestataire qui change d'espace lit « Prestataire », pas un code technique.

## Contexte

Réf : **P335.01** du fichier de pistes. Sans agence, `useProfiles.ts` mettait `profile.type` dans le message : « Espace basculé sur service_provider ». Les autres surfaces traduisent déjà ce type.

## Delta à produire

- [x] Le message passe par `profileTypeLabel` quand le profil n'a pas d'agence.
- [x] Test : prestataire, chaque type de profil sans agence, profil avec agence.

## Critères d'acceptation

- [x] AC1 — Prestataire sans agence : « Espace basculé sur Prestataire ».
- [x] AC2 — Aucun type de profil ne s'affiche en code.
- [x] AC3 — Avec une agence, son nom, comme avant.

## Hors périmètre

- Le nom de l'espace sur les autres écrans : TCK-3883 (P335.08).

## Notes d'implémentation

- Aucun texte neuf : `profile.types` existe dans les trois langues.
- Sans le correctif : 5 cas rouges sur 6, dont « Espace basculé sur service_provider ».
