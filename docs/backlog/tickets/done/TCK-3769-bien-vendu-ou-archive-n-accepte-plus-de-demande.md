---
id: TCK-3769
title: "Un bien vendu ou archivé n'accepte plus aucune demande en attente ni contre-offre"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, front, bookings, properties, pistes]
---

## Objectif utilisateur

L'agent ne promet plus un bien déjà vendu ou retiré, et le client ne reçoit plus une contre-offre qu'il ne peut pas accepter.

## Contexte

Réf : **P327.01**, **P327.05** du fichier de pistes. TCK-3542 ne refusait que la confirmation d'une offre sur un bien `sold`. Une seule règle, `GestesDeLaReservation::bienRetire()`, couvre les deux pistes. Critère accordé : V7.

## Décision du porteur (déléguée) — P327.01

> sur un bien `sold`, `propose()` est refusé (`booking.property_unavailable`, 422), jugé après le verrou du bien, pris avant celui de la réservation comme dans `accept()`, et `abilities.counter_offer` est faux ; côté client, la contre-offre déjà partie se décline et ne s'accepte plus : même rendu que pour un bien supprimé (« Ce bien n’est plus disponible. », « Décliner » seul), sur la carte de « Mes réservations » comme sur la fiche, `answer_counter_offer` restant vrai, et le refus `booking.property_unavailable` d'`accept` s'y dit avec la même phrase ; rien ne change pour les autres statuts du bien ; aucun texte neuf ; tests : bien `sold` → contre-offre 422, aucun avis, droit faux ; contre-offre partie avant la vente → « Accepter » absent, décliner 200 ; bien `available` inchangé

## Décision du porteur — P327.05

> sur un bien `archived`, aucune demande en attente ne se confirme, et sur un bien `sold` ni le séjour ni la candidature : `booking.property_unavailable`, jugé dans `conflitALaConfirmation()`, donc `abilities.confirm` et la contre-offre acceptée compris ; la règle de P327.01 vaut aussi pour `archived` ; refuser et annuler restent ouverts ; rien ne change pour `rented`, `unavailable` et `under_maintenance` ; tests : un cas par nature et par statut, droits compris ; bien remis en ligne → confirmation acceptée

## Hypothèses (mode sans humain)

- Le message du client est celui d'un bien supprimé (`bookings.client.bienSupprime`), sur la carte, sur la fiche et au refus d'`accept` : aucun texte neuf.
- La liste du client demande `properties.status` pour lire l'état du bien ; `property_deleted` ne change pas.

## Delta attendu

- [x] API : `GestesDeLaReservation::bienRetire()`, lu par `conflitALaConfirmation()`, par `abilities.counter_offer` et par `BookingCounterOfferService::propose()`.
- [x] API : `propose()` verrouille le bien avant la réservation, comme `accept()`.
- [x] Front : la contre-offre d'un bien vendu ou archivé se décline et ne s'accepte plus.

## Critères d'acceptation

- [x] Séjour, candidature, offre × `sold`, `archived` → `confirm` faux, 422 ; refuser et annuler restent.
- [x] Bien remis en ligne → confirmation 200.
- [x] Contre-offre sur un bien `sold` ou `archived` → 422, aucun avis, droit faux ; les autres statuts ne changent pas.
- [x] Contre-offre partie avant : « Accepter » absent, décliner 200, `answer_counter_offer` vrai.

## Hors périmètre

- L'acompte d'un séjour déjà confirmé sur un bien vendu ou archivé reste payable.
- `rented`, `unavailable` et `under_maintenance` : inchangés, par décision.

## Notes d'implémentation

- Ablation : les tests écrits d'abord rougissent sans la règle (9 à l'API) ; `contreOffreSansBien()` et le code du refus retirés → 5 rouges au front.
