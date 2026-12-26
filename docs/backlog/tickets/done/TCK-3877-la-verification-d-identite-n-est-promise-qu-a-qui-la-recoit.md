---
id: TCK-3877
title: "« Vérification d'identité, toujours envoyée » ne paraît plus qu'à ceux qui la reçoivent"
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
    - "docs/features.md#23-notifications"
  models:
    - "docs/models-spec.md#42-kycdossier-"
    - "docs/models-spec.md#99-notificationpreference-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [back, notifications, kyc, prestataire, pistes]
---

## Objectif utilisateur

L'agent, le bailleur et le prestataire ne lisent plus la promesse d'un avis que rien ne leur envoie.

## Contexte

Réf : **P335.04** du fichier de pistes. Le catalogue imposait `identity_verification` à cinq personas. Le verdict KYC ne part qu'aux administrateurs de l'agence : les pièces d'un profil n'ouvrent aucun dossier KYC.

## Décision du porteur

> la ligne imposée `identity_verification` ne reste que pour les personas qui reçoivent ce verdict, l'administration d'agence et l'hôte ; elle quitte l'agent, le bailleur et le prestataire ; `NotificationPreferencesCatalogTest` est adapté ; l'avis sur la pièce d'un profil viendra avec sa vérification, hors de ce ticket ; test : pour chaque ligne imposée et chaque persona, un émetteur existe ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `PreferenceCatalog::IMPOSED` : la ligne ne reste qu'à `admin-agence` et `hote`.
- [x] Test : pour chaque ligne imposée et chaque persona, le vrai service rend le verdict, et la ligne suit l'avis reçu.
- [x] Tests existants de l'API et de l'écran adaptés.

## Critères d'acceptation

- [x] AC1 — `?persona=agent`, `bailleur` et `prestataire` : pas de ligne `identity_verification`.
- [x] AC2 — `admin-agence` et `hote` : la ligne reste, avec ses canaux fixes.
- [x] AC3 — Une ligne imposée neuve sans émetteur au test fait échouer la suite.

## Hors périmètre

- L'avis sur la pièce d'un profil, qui viendra avec sa vérification.

## Notes d'implémentation

- Aucun texte neuf, aucun avis envoyé ne disparaît.
- Un agent qui est aussi administrateur retrouve la ligne sous son profil d'administrateur.
- Ablation (anciennes personas remises) : 2 rouges sur 6, dont le test des émetteurs, qui nomme `agent`, `bailleur` et `prestataire`.
