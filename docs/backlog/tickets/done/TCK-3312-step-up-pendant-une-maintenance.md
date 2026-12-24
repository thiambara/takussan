---
id: TCK-3312
title: "L'opérateur confirme son second facteur pendant une fenêtre de maintenance, et peut la lever"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, front, maintenance, 2fa, pistes]
---

## Objectif utilisateur

Que l'opérateur qui a ouvert une fenêtre de maintenance puisse la lever, même vingt minutes plus tard.

## Contexte

Réf : **P276.01** du fichier de pistes. Lever la fenêtre exige un second facteur de moins de 10 minutes (TCK-3070), que la fenêtre elle-même empêchait de confirmer : `MaintenanceService::shouldBlock()` ne laissait passer que la connexion et `GET auth/me` (TCK-1174).

## Décision du porteur

« `POST api/auth/two-factor/step-up` passe pendant une fenêtre de maintenance, en lecture seule comme en arrêt complet, et rien d'autre de la famille 2FA ; tests, par mode : confirmation périmée → step-up 200 → fenêtre levée, `auth/two-factor/*` voisins toujours 503 ; garde : ce que la console appelle hors d'`api/admin` figure dans la liste »

## Delta à produire

- [x] `POST api/auth/two-factor/step-up` dans `MaintenanceService::AUTH_EXEMPT`.
- [x] Garde côté front : chaque adresse que la console appelle hors de `/api/admin` est dans cette liste, ou nommée avec la raison d'attendre.

## Critères d'acceptation

- [x] AC1 — En `read_only` comme en `down`, confirmation périmée → step-up 200 → fenêtre levée.
- [x] AC2 — Les routes voisines de `auth/two-factor/*` rendent toujours 503.
- [x] AC3 — Un appel neuf de la console hors de `/api/admin`, non rangé, fait rougir la garde.

## Hors périmètre

- Les lectures dont la console se passe pendant une fenêtre (espaces du compte, choix d'un lieu) : nommées par la garde, toujours refusées en `down`.

## Notes d'implémentation

- La garde vit côté front (`console-pendant-une-maintenance.test.ts`) : c'est un appel ajouté à la console qui la rend fausse, et `web-ci` se déclenche sur lui.
- Ablation : sans l'exemption, les deux modes rendent 503 au step-up, et la garde du front nomme `/api/auth/two-factor/step-up`.
