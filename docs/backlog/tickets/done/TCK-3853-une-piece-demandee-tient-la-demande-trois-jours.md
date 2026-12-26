---
id: TCK-3853
title: "Une pièce demandée au client tient la demande trois jours, et l'avis dit la date limite"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-325--deux-échéances-sur-le-même-objet-dont-la-plus-courte-défait-la-plus-longue"
tags: [backend, frontend, booking, dossier, expiration, pistes]
---

## Objectif utilisateur

Le client à qui l'agence demande une pièce a le temps de la déposer, et sait jusqu'à quand.

## Contexte

Réf : **P325.03** du fichier de pistes. « Demander » datait la pièce et prévenait le client sans toucher à l'échéance : demandée à 47 h, la demande expirait à 48 h et le dépôt rendait 422 `booking.dossier_closed`. ADR-0110, amendé le 2026-12-25 (« une pièce demandée tient la demande trois jours »), tranche.

## Décision du porteur

> une colonne neuve et nullable, `booking_dossier_items.first_requested_at`, avec son `down()`, posée à la première demande d'une pièce et jamais réécrite ; les pièces déjà demandées restent nulles et leur échéance ne change pas ; la règle accordée s'applique telle quelle : sur le modèle de la contre-offre, la première demande d'une pièce tient la demande trois jours, jamais raccourcie si l'échéance est déjà plus lointaine ; redemander la même pièce ne prolonge pas ; l'avis au client dit la date limite ; au dépôt de la dernière pièce demandée, ou à la fin des trois jours, le seuil de l'agence repart ; elle vaut pour une candidature ou une offre sans date, la date d'une offre datée restant sa seule échéance ; `response_deadline` et les deux tâches suivent la même règle ; tests : pièce demandée à 47 h → dépôt accepté à 49 h ; redemandée le lendemain → même date limite ; offre datée → échéance inchangée ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- La règle ne vit que dans `BookingExpirationService` : `response_deadline`, `ExpirePendingBookingsJob` et `ExpireBookings` la lisent au même endroit.
- « Reçue » garde son sens : un document vivant.
- `expire-now` ne regarde pas les pièces.
- Hypothèses, la décision ne le disant pas :
  - une demande que rien ne fait expirer (agence au seuil 0, sans échéance propre) n'en gagne pas une : l'avis part sans date ;
  - l'avis dit l'échéance de la demande (`response_deadline`), donc la date de l'acheteur pour une offre datée ;
  - la fin des trois jours tombée dans une fenêtre de maintenance est repoussée comme toute échéance (ADR-0147).

## Delta à produire

- [x] Migration : `booking_dossier_items.first_requested_at`, nullable, avec `down()`.
- [x] `BookingDossierService::request()` la pose, sous le verrou de la réservation.
- [x] `BookingExpirationService` : `responseDeadline()`, `expire()` et le choix du balayage lisent les pièces demandées.
- [x] `booking.dossier_piece_requested` porte `deadline` ; textes de l'API et de la cloche, avec et sans date.
- [x] La liste des réservations lit les pièces demandées en une requête pour la page.

## Critères d'acceptation

- [x] Candidature, pièce demandée à 47 h → en attente et dépôt accepté à 49 h ; l'avis donne la fin des trois jours.
- [x] Redemandée le lendemain → même date limite.
- [x] Au dépôt, puis sans dépôt à la fin des trois jours → l'agence a son seuil entier, puis la demande expire.
- [x] Échéance déjà plus lointaine → inchangée ; offre datée → inchangée ; agence au seuil 0 → toujours aucune.
- [x] Pièce demandée avant la migration, redemandée après → échéance inchangée.
- [x] Cent demandes tenues ne retardent pas l'expiration d'une demande échue.

## Hors périmètre

- `docs/features.md` et `docs/models-spec.md` : `/sync-specs`.
- Le garant retiré emporte ses pièces, donc la tenue qu'elles donnaient.

## Notes d'implémentation
- Une pièce déjà demandée se reconnaît à `requested_at` rempli et `first_requested_at` nul : la redemander laisse la colonne nulle.
- `request()` verrouille maintenant la réservation avant la pièce, comme l'expiration : sans cela, l'avis pouvait annoncer une date sur une demande que la tâche venait de fermer.
- Une pièce remplacée réécrit `received_at` et fait repartir le seuil, au plus tard de la fin des trois jours.
- Le balayage se teste par les réservations qu'il verrouille, pas par un paquet de cent : sans l'exclusion, PostgreSQL rendait la demande échue en premier et le test restait vert.
- Ablations, rouges : la tenue (6 tests), la reprise du seuil (4), la relecture dans `expire()` (1), l'exclusion du balayage (1) et sa branche « déposée récemment » (1), l'offre datée (1), la première date réécrite (2), le préchargement de la liste (1).
- L'avis porte un instant, pas un jour : les trois jours se comptent à l'heure près. Un avis d'avant la règle se lit sans date.
- `BookingDossierTest` comptait toute lecture de `booking_dossier_items` par la liste : il ne compte plus que la complétude, la lecture des pièces demandées ayant son propre compte.
