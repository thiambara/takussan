---
id: TCK-3757
title: "Une offre d'achat expire à la date choisie par l'acheteur, pas au seuil de l'agence"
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
tags: [backend, frontend, booking, offer, expiration, pistes]
---

## Objectif utilisateur

L'agence qui lit « Elle tient jusqu'au 5 décembre » a jusqu'au 5 décembre pour répondre, et l'acheteur garde l'offre qu'il a datée.

## Contexte

Réf : **P325.01** du fichier de pistes. Le seuil de l'agence (48 h par défaut) fermait une offre que la fiche disait valable vingt jours. ADR-0110, amendé le 2026-12-25, tranche.

## Décision du porteur

> la date de validité choisie par l'acheteur tient lieu d'échéance, sans durée maximale, et le seuil de l'agence ne ferme plus cette offre, dans `responseDeadline()` et dans les tâches ensemble, contre-offre refusée ou échue comprise ; une offre sans date garde le seuil ; l'agence peut toujours refuser à la main ; tests : offre valable vingt jours, seuil de 48 h → en attente au troisième jour, expirée après sa date ; sans date → 48 h ; spec : ADR-0110 et `docs/features.md`, écrite par la session

## Delta à produire

- [x] `BookingExpirationService::responseDeadline()` rend la date de l'acheteur pour une offre datée, contre-offre refusée ou échue comprise ; une contre-offre ouverte la tient toujours.
- [x] La tâche au seuil ne lit plus ces offres, et `expire()` le rejuge sous verrou ; `ExpireBookings` les ferme à leur date.
- [x] La fiche : « Valable jusqu'au » et « Elle tient jusqu'au » lisent la date de l'acheteur ; pour une offre sans date, `response_deadline`.

## Critères d'acceptation

- [x] Offre valable vingt jours, seuil de 48 h → en attente au troisième jour, expirée (`deadline`) après sa date.
- [x] Offre sans date → 48 h, sur l'API et sur la fiche.
- [x] Contre-offre refusée ou échue sur une offre datée → échéance à la date de l'acheteur.
- [x] Cent offres datées ne retardent pas l'expiration d'une offre échue.

## Hors périmètre

- Une durée maximale de validité : la décision n'en veut pas.
- `docs/features.md`, qui dit encore « à livrer » : `/sync-specs`.

## Notes d'implémentation

- `offer_expires_at` et `expires_at` s'écrivent ensemble à la création. Sans `expires_at` (ligne ancienne), l'offre garde le seuil : aucune tâche ne la fermerait sinon.
- Ablations, rouges : la règle seule (3 tests), l'exclusion de la tâche seule (2 tests), la lecture de la fiche (offre sans date).
