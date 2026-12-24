---
id: TCK-3526
title: "En lecture seule, un compte existant entre par téléphone, et les lectures en POST passent"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3498]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#60-maintenancewindow-"
  adr:
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [back, front, auth, maintenance, pistes, adr-0147]
---

## Objectif utilisateur

Une personne connue par son seul numéro consulte son espace pendant une maintenance en lecture seule ; quand l'entrée lui est refusée, l'écran dit pourquoi et jusqu'à quand.

## Contexte

Réf : **P294.08** du fichier de pistes, `validé`. Critère accordé : V2 (voies de connexion pendant une fenêtre). ADR-0147, points 5 et 6.

## Décision du porteur

> en `read_only` seulement, passent `phone/request-code`, `phone/verify-code` et `oauth/2fa` pour un compte existant, sans qu'aucun compte ne se crée ni que la réponse dise si le numéro est connu, puis `POST share/{token}` et `broadcasting/auth` ; routes nommées une à une ; `forgot-password` et l'inscription restent fermés ; l'écran du téléphone dit la maintenance quand elle le refuse ; tests : chaque route passe en `read_only` et rend 503 en `down`, numéro inconnu → aucun compte créé ; spec : ADR-0147, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- Un numéro sans compte est refusé (503) **après** le code juste, et reçoit jusque-là les réponses d'un numéro connu. Seul le titulaire du numéro apprend donc qu'il n'a pas de compte ; un code faux ne dit rien. Un 422 « code incorrect » l'aurait caché aussi à lui, en lui mentant.
- Le compte que le Radar a créé pour un numéro est un compte existant : il entre, conditions acceptées comprises.

## Delta à produire

- [x] `MaintenanceService` : `READ_ONLY_OPEN` et l'adresse exacte de `POST share/{token}`, en `read_only` seulement.
- [x] `PhoneLoginService::authenticate()` : aucun compte créé pendant une fenêtre, et le code n'est pas consommé.
- [x] `useEntreeParTelephone` : le refus de maintenance passe par `messageErreurApi`, qui dit l'heure de fin.
- [x] Tests : `MaintenanceModeTest`, `porte-par-numero.tck-2604.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Chaque route nommée passe en `read_only` et rend 503 en `down` ; inscription, mot de passe oublié, vérification de téléphone d'un compte et téléchargement partagé rendent 503 dans les deux modes.
- [x] AC2 — En `read_only`, un compte connu par son numéro ouvre sa session ; un compte social à second facteur aussi.
- [x] AC3 — Un numéro inconnu reçoit les mêmes réponses qu'un numéro connu, à la demande et sur un code faux ; avec le code juste, 503 et aucun compte créé. La fenêtre finie, le même code ouvre le compte.
- [x] AC4 — L'écran du téléphone dit la maintenance et sa fin, à la demande comme à la vérification.

## Hors périmètre

- L'ADR-0147 et les specs : la décision les confie à la session du porteur.
- Le rappel d'OAuth est un `GET` : en `read_only` il passe déjà, et peut créer un compte. La décision ne le nomme pas.
- Le tunnel de réservation (`useIdentiteParTelephone`) garde son message générique : la demande de réservation elle-même est refusée pendant la fenêtre.

## Notes d'implémentation

- `AUTH_EXEMPT` reste à part : elle vaut dans les deux modes, et `console-pendant-une-maintenance.test.ts` (front) la lit par motif.
- La réclamation du Radar et l'invitation par code passent aussi par `authenticate()` ; leurs routes restent fermées pendant une fenêtre.
- Ablation (API) : une route retirée de la liste, 1 ou 2 rouges selon la route ; adresse du partage sans sa borne, 1 ; `down` jugé comme `read_only`, 15 ; compte créé malgré la fenêtre, 1 ; code consommé au refus, 1. Front : 2 rouges avant correctif.
