---
id: TCK-3313
title: "Le lien d'un ancien courriel coupe ou espace l'alerte rattachée à un compte"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#23-savedsearch-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
  adr:
    - "docs/adr/0050-alertes-de-recherche-un-seul-moteur-et-des-abonnes-sans-compte.md"
tags: [back, search, alertes, pistes]
---

## Objectif utilisateur

Une personne qui se désinscrit par le lien d'un courriel ne reçoit plus cette alerte, même rattachée entre-temps à son compte.

## Contexte

Réf : **P271.03** du fichier de pistes. Le rattachement (`POST /api/saved-searches/claim`) supprimait l'abonné, donc
l'empreinte du jeton que portent les courriels déjà partis : la désinscription répondait `unsubscribed` sans rien couper.

## Décision du porteur

la recherche rattachée garde l'empreinte du jeton d'origine dans une colonne nullable et indexée (jamais le jeton), et la désinscription comme l'espacement agissent sur elle : désinscription → fréquence `off` ; la page qui lit le jeton la trouve aussi ; un jeton inconnu garde la réponse neutre d'aujourd'hui ; l'empreinte part avec la recherche et n'est rendue par aucune ressource ; tests : alerte rattachée, désinscrite puis espacée par l'ancien jeton, jeton inconnu

## Contrat de données

- `saved_searches.unsubscribe_token_hash` : chaîne de 64, nullable, indexée. Rendue par aucune ressource.
- Les trois routes `public/search-alerts/{by-token,unsubscribe,frequency}` gardent leurs réponses.

## Delta à produire

- [x] Migration `2026_12_23_331300`, avec son `down()`.
- [x] `SavedSearchController::claim()` recopie l'empreinte de l'abonné.
- [x] `PublicSearchAlertController` : la désinscription, l'espacement et la lecture agissent sur la recherche rattachée.
- [x] Tests dans `SearchAlertClaimTest`.

## Critères d'acceptation

- [x] AC1 — Alerte rattachée, désinscrite par l'ancien jeton → `off` ; espacée → `weekly` ; les autres recherches du compte
  ne bougent pas.
- [x] AC2 — `by-token` rend l'alerte rattachée, `kind: unsubscribe`.
- [x] AC3 — Jeton inconnu → 404 à la lecture, réponses neutres aux gestes, rien d'écrit.
- [x] AC4 — Recherche supprimée : l'empreinte part avec elle.

## Hors périmètre

- L'écran du rattachement promis par la spec.
- Les alertes rattachées avant la migration : leur empreinte n'existe plus nulle part.

## Notes d'implémentation

- Un jeton d'une alerte désinscrite puis espacée la rouvre à `weekly` : c'est le geste explicite de la page, pas l'effet d'un
  analyseur de liens, qui ne fait que lire.
- Cinq ablations rouges : empreinte non recopiée, chacune des trois lectures, et la colonne visible.
