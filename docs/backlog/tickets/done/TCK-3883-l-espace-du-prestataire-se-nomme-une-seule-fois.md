---
id: TCK-3883
title: "L'espace du prestataire se nomme une seule fois, et ses avis et ses pièces se trouvent"
status: done
phase: P3
family: applicatif
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#111-avis--réputation"
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [front, profil, navigation, prestataire, pistes]
---

## Objectif utilisateur

Le prestataire reconnaît son espace partout, trouve ses avis dans le menu et sait qu'une pièce lui manque.

## Contexte

Réf : **P335.08** du fichier de pistes. L'espace sans agence s'écrivait « Prestataire » deux fois au choix d'espace et au menu, et « Personnel » dans « Moi ». L'entrée des avis reçus lui était fermée, et « À régler » ne lisait que les pièces du bailleur.

## Décision du porteur

> un espace sans agence a un seul nom partout, « Prestataire », sans sous-ligne quand elle répète le nom, dans l'écran de choix, le menu et « Moi » ; l'entrée de menu des avis reçus s'ouvre au prestataire ; « À régler » lit aussi ses pièces requises manquantes, avec un texte qui ne parle pas de reversements ; tests : un par écran, et pièce requise envoyée → rien dans « À régler » ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `identiteDEspace` : le nom et la sous-ligne d'un espace, lus par l'écran de choix, le menu, la feuille du téléphone et « Moi ».
- [x] Entrée « Avis reçus » ouverte au prestataire.
- [x] « À régler » : les pièces requises du prestataire actif, avec son propre texte.
- [x] Textes `fr` et `en`, texte français en `wo` ; « Personnel » retiré.
- [x] Tests : un par écran.

## Critères d'acceptation

- [x] AC1 — Choix d'espace, menu, feuille et « Moi » : « Prestataire » une seule fois.
- [x] AC2 — Un espace d'agence garde son nom et sa sous-ligne.
- [x] AC3 — « Avis reçus » est au menu du prestataire et mène à `/app/profile/reviews`.
- [x] AC4 — Pièce d'identité manquante : « À régler » mène à « Vos pièces » sans parler de reversements ; envoyée : rien, même si une pièce facultative manque.

## Hors périmètre

- Compter les agences dans la sous-ligne : la liste des agences est P335.05, qui attend P334.03.
- « Mes espaces en bref » et la carte de « Mes espaces », qui répètent aussi le rôle : la décision ne les cite pas. Signalé dans la PR.

## Notes d'implémentation

- La doublure `mockTraductionsServeur` ne formate pas les messages : le compte des pièces se juge sur `createTranslator`.
- Avant le correctif : 9 cas neufs rouges.
