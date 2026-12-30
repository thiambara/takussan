---
id: TCK-3630
title: "Un second facteur faux ne brûle plus le code SMS de connexion"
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
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-308--codes-et-compteurs-consommés-avant-un-geste-qui-échoue"
tags: [back, front, auth, telephone, 2fa, pistes]
---

## Objectif utilisateur

Qui se trompe de code d'application à la connexion le ressaisit, sans redemander un SMS ni recommencer.

## Contexte

Réf : **P308.01** du fichier de pistes. Le code SMS était consommé dès qu'un second facteur était fourni, avant que ce facteur soit jugé, et l'écran n'offrait alors ni renvoi ni retour. ADR-0033, amendement du 2026-12-25, points 1 et 2.

## Décision du porteur

> le code SMS n'est consommé qu'une fois le second facteur accepté ; un facteur faux compte un essai sur le code (cinq → code mort) et sur les bornes déjà en place, qui ne bougent pas ; au front, l'écran de connexion et celui de l'invitation lisent `requires_2fa` d'un 401, disent « Code invalide. », et offrent le renvoi du code SMS et le retour au numéro ; tests : TOTP faux puis juste, même code SMS → session ouverte ; cinq facteurs faux → code mort ; usage unique tenu face à deux requêtes simultanées ; écrans sur un vrai `ApiError(401)` ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0033 § 5, amendée par la session

## Contrat de données

`POST /api/auth/phone/verify-code` et `POST /api/public/invitations/{token}/verify` gardent leurs réponses : 401 `requires_2fa` pour un facteur faux, 422 `phone_code_invalid` pour un code faux, expiré ou mort.

## Contraintes strictes (métier)

- L'usage unique tient face à deux demandes simultanées avec le même code.
- Un facteur faux compte un essai sur le code, et un échec contre le numéro comme avant. Les bornes ne bougent pas.
- Aucun texte wolof neuf : la clé `wo` porte le texte français.

## Delta à produire

- [x] `CodeReserve` et `PhoneVerificationService::reserveCodeFor()` : vérifier et consommer deviennent deux temps.
- [x] `PhoneLoginService::authenticate()` consomme à la session ouverte, rend le code sur tout autre refus.
- [x] Connexion et invitation lisent `requires_2fa` d'un 401, disent « Code invalide. », offrent le renvoi et le retour au numéro.

## Critères d'acceptation

- [x] AC1 — TOTP faux puis juste, même code SMS : session ouverte.
- [x] AC2 — Cinq facteurs faux : le code est mort (422).
- [x] AC3 — Deux demandes simultanées : une seule session.
- [x] AC4 — Les deux écrans, sur un vrai `ApiError(401)`, affichent « Code invalide. » et gardent le code SMS.

## Hors périmètre

- La feuille de compte de l'assistant de publication partage le même automate : elle gagne le message et le retour à l'étape du code, sans bouton de renvoi à l'étape du second facteur.

## Notes d'implémentation

- Ablations, une par une : consommer sur un facteur faux → 3 rouges ; ne pas compter l'essai → 1 ; retirer l'`add` atomique → la course seule.
- L'`add` précède la lecture du code : une demande qui attendait la réserve ne trouve plus le code que l'autre vient de consommer.
- Par la route, le limiteur `auth-phone-verify` (4 essais par numéro en 15 min) ferme avant le cinquième facteur faux : le test l'éteint.
- Un compte bloqué (403) rend aussi le code : aucune session n'a été ouverte.
- Au second facteur, un 422 veut dire que le code SMS est mort : l'écran revient aux six cases, comme à l'étape des conditions.
