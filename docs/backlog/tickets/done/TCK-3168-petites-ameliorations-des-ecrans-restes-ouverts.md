---
id: TCK-3168
title: "Écrans restés ouverts : capacités relues après un refus, bail gardé quand la réservation ne se relit pas, 404 sans « Réessayer »"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#14-location-longue-durée-baux"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

La personne dont l'écran est resté ouvert ne garde pas un bouton qu'on vient de lui refuser, ne perd pas le bail
qu'elle rédige, et ne se voit pas proposer de réessayer ce qui n'existe plus.

## Contexte

Réf : **P262.09** du fichier de pistes. Suite de TCK-2814 (nature de l'erreur) et de TCK-3160 (relecture en panne).

## Décision du porteur (déléguée)

validé — les trois points du front : (1) un geste refusé en 403 fait relire les capacités, une seule fois ; (2) sur le bail créé depuis une réservation, une relecture en échec garde la réservation déjà lue et la saisie, et un premier chargement en échec offre « Réessayer » ; (3) les fiches de visite et de réservation passent par `natureDeLErreur`, sans « Réessayer » sur un 404 ; reste : V2, la route `PATCH /api/profiles/{id}/suspend`, à aligner sur l'autre ou à retirer, au porteur

## Contrat de données

`GET /api/me/capabilities`, `GET /api/bookings/{id}` et `GET /api/property-visits/{id}`, inchangés.

## Direction UX / Artistique

Rien de neuf : le bloc d'erreur et ses phrases existent déjà.

## Contraintes strictes (métier)

- Aucune règle d'accès ne change : l'API reste seule juge du geste.
- Un premier chargement en 403 ou en 404 ne propose jamais « Réessayer » (TCK-2814).

## Delta à produire

- [x] Un geste refusé (403) périme les capacités lues ; plusieurs refus simultanés n'en font partir qu'une lecture.
- [x] Le bail tiré d'une réservation garde son formulaire quand la réservation ne se relit pas ; son premier
  chargement en panne se réessaie.
- [x] Les fiches de visite et de réservation disent panne, refus et absence par le point unique.
- [x] Texte de panne de la réservation, `fr` et `en` ; en `wo`, le texte français.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Geste en 403 : une seule lecture de plus des capacités, et le bouton retiré disparaît.
- [x] AC2 — Deux gestes refusés ensemble : une seule lecture. Un geste en 422 ou en 500 : aucune.
- [x] AC3 — Bail depuis une réservation, relecture en 503, 429, 403 ou 404 : le formulaire et la saisie restent.
- [x] AC4 — Même écran, premier chargement en 503 : « Réessayer », qui ouvre le formulaire ; en 404, pas de reprise.
- [x] AC5 — Visite et réservation en 404 : l'absence, sans « Réessayer » ; en 503 : la panne, avec ; en 403 : inchangé.

## Hypothèses

- « Une relecture en échec garde la saisie » vaut pour tout échec, refus et absence compris : la décision ne distingue
  pas. TCK-3160 fait remplacer une FICHE refusée ; ici c'est une saisie, et l'API juge le bail à l'envoi.
- « Une seule fois » vaut par vague de refus : un geste refusé plus tard relit de nouveau.

## Hors périmètre

- Les gestes passés par une action serveur : elle rend un résultat au lieu de lever, sans statut.

## Reste à faire

V2, la route `PATCH /api/profiles/{id}/suspend`, à aligner sur l'autre ou à retirer, au porteur

## Notes d'implémentation

- Avant correctif : 11 rouges (2 sur les capacités, 1 sur la visite, 2 sur la réservation, 6 sur le bail).
- La relecture vit dans le `MutationCache` du client, et non dans `useApiMutation` : huit hooks et plusieurs écrans
  appellent `useMutation` directement (référent d'un client, suspension d'un membre).
- Ablations, chacune rouge : relecture retirée (2), `cancelRefetch: false` retiré (1), toute erreur relit (3), le bail
  remplacé sur `isError` (4), la nature de l'erreur retirée du bail (1), de la visite (2), de la réservation (2).
- « Réservation introuvable. » servait aussi aux pannes : elle ne dit plus que l'absence.
