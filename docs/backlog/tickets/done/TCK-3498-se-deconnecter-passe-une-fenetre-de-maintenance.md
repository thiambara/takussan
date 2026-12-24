---
id: TCK-3498
title: "Se déconnecter et fermer une session passent une fenêtre de maintenance"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-1174, TCK-3312]
blocks: []
spec_refs:
  features: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [api, maintenance, session, securite, pistes]
---

## Objectif utilisateur

Une personne qui se déconnecte pendant une maintenance l'est vraiment, et peut couper la session d'un appareil perdu sans attendre la fin.

## Contexte

Réf : **P294.07** du fichier de pistes. La fenêtre répondait 503 à la déconnexion ; le front effaçait son cookie et disait la personne déconnectée, et le jeton vivait jusqu'à son échéance. Critère accordé : V2 (session).

## Décision du porteur

> `POST auth/logout` et `DELETE auth/sessions/{id}` passent en `read_only` et en `down` ; rien d'autre de la famille ; tests, par mode : déconnexion → 200 et jeton refusé ensuite, session fermée → 204, voisins toujours 503 ; spec : ADR-0147, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- La lecture des sessions (`GET auth/sessions`) reste fermée en `down` : la décision n'ouvre que les deux gestes.

## Delta à produire

- `MaintenanceService` : `POST api/auth/logout` dans `AUTH_EXEMPT` ; `DELETE api/auth/sessions/{id}` par une adresse exacte, l'identifiant ne pouvant pas s'écrire dans la liste.

## Critères d'acceptation

- [x] Dans les deux modes : session fermée, 204 ; déconnexion, 200 ; les deux jetons sont refusés (401) après la fenêtre.
- [x] Les voisins restent à 503 : profil, demande de suppression, second téléphone, 2FA, mot de passe oublié.

## Hors périmètre

- L'ADR-0147 : la décision la confie à la session du porteur.
- Le relais du front (`api/auth/logout/route.ts`) efface toujours le cookie quand l'API refuse ou ne répond pas.

## Notes d'implémentation

- `AUTH_EXEMPT` garde sa forme : `console-pendant-une-maintenance.test.ts` (front) la lit par motif, et n'y attend que des `GET` et des `POST`.
- Ablation : sans l'adresse exacte de la fermeture, 503 au lieu de 204 dans les deux modes.
