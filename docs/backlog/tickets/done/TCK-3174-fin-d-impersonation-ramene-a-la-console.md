---
id: TCK-3174
title: "La fin d'une session d'impersonation ramène toujours à la console"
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
  models:
    - "docs/models-spec.md#83-impersonationsession-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-254--console-super-admin-refondue-et-impersonation"
tags: [front, impersonation, pistes]
---

## Objectif utilisateur

Un opérateur dont la session d'impersonation vient de finir n'est pas laissé devant les données de la cible.

## Contexte

Réf : **P254.02** du fichier de pistes.

**Décision du porteur** : « quand la session d'impersonation n'existe plus, quelle qu'en soit la cause, la bannière ramène à la fiche de la cible dans la console par un chargement complet, qui vide le cache ; tests : 404 à la relecture, témoin échu avant la minuterie »

## Contrat de données

- `GET /api/impersonation/current` (route handler du front) : une session, ou 404 / 401 quand elle n'existe plus. Inchangé.

## Contraintes strictes (métier)

- Le retour est un chargement complet, qui vide le cache de requêtes (ADR-0055, amendement du 2026-12-23, point 3).
- Une panne de lecture (502) ne vaut pas une fin de session.

## Delta à produire

- [x] `ImpersonationBanner` : le passage de « session ouverte » à « plus de session » ramène à la fiche de la cible.
- [x] Tests de la bannière, portés sur le harnais commun (`rendre`, `doublerLApi`).

## Critères d'acceptation

- [x] AC1 — 404 à la relecture : `window.location.assign('/super-admin/users/<cible>')`, une seule fois.
- [x] AC2 — Témoin échu avant la minuterie : même retour.
- [x] AC3 — 502 à la relecture : la bannière reste, aucune navigation.
- [x] AC4 — À l'échéance et par « Quitter » : la session se ferme et le même retour a lieu.

## Hors périmètre

- Le délai de découverte : la relecture reste à la minute, ou au retour sur l'onglet.
- `GET /api/impersonation/current` efface les cookies sur toute réponse non 2xx de l'API, 500 compris.

## Notes d'implémentation

- Sans l'effet qui suit la session, AC1 et AC2 rougissent (aucun appel à `assign`), les cinq autres cas restent verts.
- Une première lecture déjà nulle ne navigue pas : la page n'a vu aucune session, et n'a pas de cible à qui revenir.
