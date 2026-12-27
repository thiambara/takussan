---
id: TCK-3588
title: "L'échange avec Google ou Facebook est borné, et son échec se dit au lieu d'une erreur 500"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [back, front, auth, oauth, pistes]
---

## Objectif utilisateur

La personne qui revient de Google lit pourquoi l'entrée n'a pas abouti, et n'attend pas une minute un fournisseur qui ne répond pas.

## Contexte

Réf : **P296.08** du fichier de pistes. Les deux appels au fournisseur partaient sans délai, et un code expiré ou une panne rendait 500 « Server Error ».

## Décision du porteur

> `connect_timeout` 5 s et `timeout` 10 s dans `services.google` et `services.facebook` ; refus du fournisseur → 422 `auth.oauth_state_invalid`, panne ou délai dépassé → 502 `http.bad_gateway`, chacun avec son message à l'écran ; tests : `invalid_grant` et délai dépassé → ces codes, aucun 500

## Contrat de données

`GET /api/auth/oauth/{provider}/callback` rend deux refus de plus : 422 `auth.oauth_state_invalid` (code refusé par le fournisseur) et 502 `http.bad_gateway` (panne ou délai dépassé).

## Contraintes strictes (métier)

- Les délais sont écrits dans `config/services.php`, sans variable d'environnement.
- Ni le message ni l'URL de l'exception n'entrent au journal : ils portent le `code` et le jeton du fournisseur.

## Delta à produire

- [x] `EchangeAvecLeFournisseur` : le seul endroit qui parle au fournisseur, pour Google et pour Facebook.
- [x] `connect_timeout` 5 s et `timeout` 10 s dans `services.google.guzzle` et `services.facebook.guzzle`.
- [x] Deux codes de plus dans la liste fermée du front (`oauth_expired`, `oauth_unavailable`), dits sur `/auth/login` et dans la feuille de `/publish`.

## Critères d'acceptation

- [x] AC1 — Les deux appels portent leurs délais, pour les deux fournisseurs.
- [x] AC2 — 400 et 401 du fournisseur → 422 `auth.oauth_state_invalid`, aucun compte créé.
- [x] AC3 — 503 du fournisseur et délai dépassé → 502 `http.bad_gateway`, au premier appel comme au second.
- [x] AC4 — Chaque code a son message aux deux portes.

## Hors périmètre

- Une alerte sur un fournisseur en panne : l'échec est journalisé (`oauth_exchange_failed`), rien ne le surveille.

## Notes d'implémentation

- Avant correctif : 10 tests rouges sur 10 à l'API, 10 sur 115 au front. Ablation des délais → 2 rouges ; des deux `catch` → 8.
- `Tests\\Support\\RetourDuFournisseur` joue le vrai pilote Socialite et ne double que le réseau : un double de `SocialiteUser` ne porte ni les délais ni la réponse brute.
- Les deux textes sont ceux que l'API donnait déjà à ces codes ; `wo` porte le français (wolof en pause).
