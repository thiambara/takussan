---
id: TCK-3879
title: "« Mes espaces » mène à « Vos pièces » au lieu de décrire des pièces à tort"
status: done
phase: P2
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
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [front, profil, pieces, prestataire, pistes]
---

## Objectif utilisateur

Le prestataire, le bailleur et l'agent trouvent la vraie liste de leurs pièces, au lieu d'une description fausse.

## Contexte

Réf : **P335.06** du fichier de pistes. La carte du prestataire demandait des « certifications » qu'aucun écran ne reçoit, et taisait la pièce d'identité que l'API attend. Celles du bailleur et de l'agent étaient incomplètes aussi.

## Décision du porteur

> « Mes espaces » ne décrit plus les pièces à fournir : ses aides sont remplacées par un lien « Vos pièces » vers `/app/pieces`, sur la seule carte du profil actif, pour le prestataire, le bailleur et l'agent ; les textes devenus orphelins sont retirés ; la colonne `certifications` ne change pas ; tests : aucune carte ne nomme une pièce ; lien présent sur le profil actif, absent des autres ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] Retirer les aides de pièces des cartes, et leurs textes dans les trois langues.
- [x] Lien « Vos pièces » vers `/app/pieces` sur la carte du profil actif.
- [x] L'intro ne parle plus d'« informations KYC » : « Une carte par profil. »
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Aucune carte ne nomme une pièce.
- [x] AC2 — Le lien est sur la carte du profil actif (agent, bailleur, prestataire), sur aucune autre.
- [x] AC3 — Profil d'administrateur actif : pas de lien, il n'a pas de carte.

## Hors périmètre

- La colonne `certifications`, inchangée.

## Notes d'implémentation

- L'intro promettait des « informations KYC propres » que la carte ne porte plus. Elle change de clé (`intro`) pour ne pas réécrire un texte wolof : `wo` porte le français.
- Sans le correctif : 4 cas rouges sur 8.
