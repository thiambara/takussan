---
id: TCK-3390
title: "Le tunnel de réservation ne dit « bien introuvable » que d'un bien introuvable"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

Le visiteur qui réserve pendant une panne garde son lien et ses dates et peut réessayer, au lieu de lire que le bien a disparu.

## Contexte

Réf : **P286.06** du fichier de pistes. La page de `/bookings` traitait toute erreur comme un 404 : une panne ou une limite de débit rendait « Bien introuvable », avec « Parcourir les biens » pour seule issue.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- « Introuvable » et « indisponible » ne se confondent pas, pour ce même bien (TCK-335).
- Un slug hors forme reste introuvable, sans appel à l'API (TCK-598).

## Delta à produire

- [x] Seul un 404 mène à l'écran « introuvable ».
- [x] Toute autre erreur est journalisée côté serveur et se dit dans la page (`EchecDuRendu`, TCK-3380), sur la même URL.

## Critères d'acceptation

- [x] AC1 — 404 : « Bien introuvable », sans alerte.
- [x] AC2 — 429, 500, 503 et API muette : une alerte et « Réessayer », jamais « Bien introuvable ».

## Hors périmètre

- Le bouton « Réessayer » de `(public)/error.tsx`, commun à tout le site public.

## Notes d'implémentation

- La mesure proposait de laisser l'erreur à `(public)/error.tsx`. Écarté : son bouton appelle `reset`, qui efface l'état d'erreur sans redemander la page au serveur (lu dans `error-boundary.js` de Next 16.4.6 ; c'est `retry` qui relit). Pour une erreur levée par la page serveur, il ne réparerait rien. Non joué dans un navigateur.
- Ablation de la page : quatre cas rouges sur seize.
