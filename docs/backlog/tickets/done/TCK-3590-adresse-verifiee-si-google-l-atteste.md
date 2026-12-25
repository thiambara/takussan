---
id: TCK-3590
title: "Une adresse n'est vérifiée à l'entrée par Google que si Google l'atteste"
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
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [back, auth, oauth, pistes]
---

## Objectif utilisateur

Une adresse que Google n'a pas vérifiée ne passe plus pour prouvée sur Takussan.

## Contexte

Réf : **P296.05** du fichier de pistes. Le rappel de Google posait `email_verified_at` sans lire `email_verified`. ADR-0033, amendement du 2026-12-25, point 1.

## Décision du porteur

> `email_verified_at` n'est posé que si le fournisseur atteste `true` ; `false` ou absent → adresse non vérifiée et courriel de vérification, comme pour Facebook ; les comptes existants ne changent pas ; tests : `true`, `false`, absent ; spec : ADR-0033, écrite ou amendée par la session

## Contrat de données

Aucun champ de plus. Lu : `email_verified` dans la réponse brute de Google.

## Contraintes strictes (métier)

- Un `true` strict, et rien d'autre : absent, `false`, `"true"` et `1` laissent l'adresse à vérifier.
- Les comptes existants ne changent pas.
- Facebook n'atteste jamais (TCK-081).

## Delta à produire

- [x] `OAuthProvisioningService` juge lui-même l'attestation ; les contrôleurs ne la passent plus en paramètre.

## Critères d'acceptation

- [x] AC1 — `true` → adresse vérifiée, aucun courriel.
- [x] AC2 — `false` ou absent → compte créé, adresse non vérifiée, courriel de vérification envoyé.
- [x] AC3 — Un compte déjà lié garde sa date de vérification.

## Hors périmètre

- À quelle fréquence Google rend `false` : non mesuré.

## Notes d'implémentation

- Avant correctif, 4 tests rouges sur 6 ; ablation du test strict → les 4 mêmes.
- Un double du contrat `SocialiteUser` n'a pas de réponse brute et n'atteste donc rien : `OAuthCallbackTest` emploie le vrai profil pour le cas vérifié.
