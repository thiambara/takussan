---
id: TCK-3759
title: "La fiche d'une demande en attente dit sa vraie échéance sous « Expire le »"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-325--deux-échéances-sur-le-même-objet-dont-la-plus-courte-défait-la-plus-longue"
tags: [frontend, booking, stay, expiration, pistes]
---

## Objectif utilisateur

Le client et l'agence lisent sur la fiche d'un séjour le jour où la demande expire vraiment.

## Contexte

Réf : **P325.02** du fichier de pistes. La fiche montrait `expires_at` (7 jours) alors que le seuil de l'agence ferme la demande plus tôt. L'API sert déjà `response_deadline` (TCK-575), que la liste lit.

## Delta à produire

- [x] `BookingDetail` : « Expire le » lit `response_deadline`, et `expires_at` à défaut, pour un séjour ou une demande sans nature.

## Critères d'acceptation

- [x] Séjour en attente aux deux dates différentes → la fiche dit `response_deadline`.
- [x] Sans `response_deadline` servie → `expires_at`.
- [x] Même libellé, même format.

## Hors périmètre

- L'offre : livrée par TCK-3757.
- La candidature, qui dit déjà « réponse attendue sous … ».

## Notes d'implémentation

- Ablation : lecture remise à `expires_at` → 2 rouges.
