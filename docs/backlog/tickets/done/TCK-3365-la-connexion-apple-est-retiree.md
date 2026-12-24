---
id: TCK-3365
title: "La connexion Apple est retirée tant qu'aucun compte Apple ni application iPhone n'est décidé"
status: done
phase: P2
family: chore
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-277--requêtes-venues-dun-autre-site-vers-les-route-handlers-de-next"
tags: [api, front, auth, oauth, dependances, pistes]
---

## Objectif utilisateur

Personne ne se voit proposer une connexion Apple qui échouerait à son retour.

## Contexte

Réf : **P277.05** du fichier de pistes, `validé` par le porteur le 2026-12-23 (décision 91). Apple renvoie `code` et `state` dans le corps d'un `POST` ; la page de retour du front ne lit que l'adresse. Aucune clé `APPLE_*` n'était posée en préproduction au relevé du 2026-11-19.

## Décision du porteur

> la connexion Apple est retirée tant qu'aucun compte Apple ni application iPhone n'est décidé : fournisseur, routes, bouton, clés `APPLE_*` des gabarits d'environnement et dépendance ; un compte déjà rattaché à Apple garde ses autres voies ; Google et Facebook inchangés ; tests : `apple/redirect` et `apple/callback` → 404, bouton absent

## Contrat de données

- `GET /api/auth/oauth/apple/redirect` et `GET|POST /api/auth/oauth/apple/callback` : 404.
- `GET /api/auth/oauth/providers` ne rend plus que `google` et `facebook`.
- Aucune migration : `users.apple_id` reste.

## Delta à produire

- [x] API : contrôleur, générateur de secret, routes, écouteur Socialite, configuration et leurs tests propres.
- [x] Le nom transmis par Apple au premier consentement (`explicitName`, `prepareDriver`) : Apple en était le seul usage.
- [x] Dépendance `socialiteproviders/apple`, et ses deux transitives `lcobucci/jwt` et `lcobucci/clock`, sans usage dans le code.
- [x] Clés `APPLE_*` des trois gabarits, et des listes qui les citaient.
- [x] Front : `apple` hors du type, du départ, du bouton et de la page de retour.

## Critères d'acceptation

- [x] AC1 — `apple/redirect` et `apple/callback` → 404, en `GET` et en `POST`, même clés posées.
- [x] AC2 — Le bouton Apple est absent, même si l'API disait le fournisseur configuré ; Google et Facebook restent.
- [x] AC3 — Un compte qui porte un `apple_id` se connecte par son mot de passe.
- [x] AC4 — `composer.lock` ne change d'aucune autre version.

## Hors périmètre

- La colonne `users.apple_id` et son effacement à la suppression du compte : gardés.
- Les textes légaux, qui citent encore Apple parmi les connexions par un tiers (`privacy.ts`, `terms.ts`).

## Notes d'implémentation

- La route générique `{provider}` n'accepte que `google` (`whereIn`) : Apple n'y retombe pas.
- `socialiteproviders/manager` reste, par Facebook ; `firebase/php-jwt` reste, par `laravel/socialite`.
- Aucune clé i18n à retirer : le nom du fournisseur était un paramètre.
