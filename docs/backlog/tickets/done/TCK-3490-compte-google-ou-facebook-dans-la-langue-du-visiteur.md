---
id: TCK-3490
title: "Un compte ouvert par Google ou Facebook porte la langue du visiteur"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [api, auth, i18n, notifications, pistes]
---

## Objectif utilisateur

Une personne qui lit le site en anglais et s'inscrit par Google ou Facebook reçoit ses messages en anglais.

## Contexte

Réf : **P296.03** du fichier de pistes, `retenu · autonome` (A1 : TCK-689 a posé la règle pour l'inscription par e-mail, la
création par téléphone la suit). `OAuthProvisioningService::provision()` n'écrivait pas `preferred_language` : le compte
gardait le défaut `fr` de la colonne.

## Delta à produire

- [x] `OAuthProvisioningService::provision()` : `preferred_language` = `app()->getLocale()` à la création.
- [x] Tests : `LangueDuCompteOAuthTest`.
- [x] Garde : `LangueDuCompteCreeTest`, tout fichier de `app/` qui crée un compte écrit sa langue.

## Critères d'acceptation

- [x] AC1 — Retour de Google ou de Facebook avec `Accept-Language: en` : compte créé, `preferred_language = en`.
- [x] AC2 — Un compte déjà lié garde sa langue.
- [x] AC3 — Une création de compte sans `preferred_language` fait rougir la garde.

## Hors périmètre

- Les comptes déjà nés en français : rien ne dit leur langue d'origine.
- Les autres pistes de l'angle 296.

## Notes d'implémentation

- Rouge avant correctif, donc ablation : `fr` au lieu de `en` pour Google et Facebook, et la garde nomme `OAuthProvisioningService`.
- La garde juge par fichier : deux créations dans un même fichier, dont une seule écrit la langue, lui échapperaient.
