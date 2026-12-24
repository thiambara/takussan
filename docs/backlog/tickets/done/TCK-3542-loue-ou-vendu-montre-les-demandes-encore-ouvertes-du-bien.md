---
id: TCK-3542
title: "Passer un bien « Loué » ou « Vendu » montre ses demandes encore ouvertes"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3007, TCK-2747, TCK-3536, TCK-3540]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, properties, bookings, visits, pistes]
---

## Objectif utilisateur

L'agent qui marque un bien « Loué » ou « Vendu » voit qui attend encore une réponse, et clôt ces demandes au même endroit.

## Contexte

Réf : **P300.08** du fichier de pistes. Le statut fermait les demandes neuves et laissait les anciennes ouvertes, sans un mot ; une offre d'achat s'acceptait encore sur un bien vendu. Critère accordé : V7.

## Décision du porteur

> au moment de passer un bien « Loué » ou « Vendu », l'écran montre les candidatures, les offres et les visites encore ouvertes, et propose de les refuser ou de les annuler avec l'avis existant, aucune cochée d'avance ; à la confirmation, seule une offre d'achat sur un bien `sold` est refusée (`booking.property_unavailable`, `abilities.confirm` compris) ; sur un bien `rented`, l'écran prévient sans refuser, la candidature pour après la fin du bail restant acceptable (décision 6 du porteur, TCK-2747) ; rien ne change pour `unavailable` et `under_maintenance` ; tests : offre sur un bien vendu → 422 et geste absent ; candidature sur un bien loué → avertissement, confirmation 200 ; changement de statut → demandes ouvertes servies

## Hypothèses (mode sans humain)

- Les demandes cochées se closent AVANT le changement de statut : si l'une est refusée, le bien ne bouge pas et la raison se lit sous sa ligne. L'ordre inverse perdait l'échec, la page se rafraîchissant dès le statut changé.
- Une demande en attente se refuse, une demande déjà acceptée s'annule ; celle que le lecteur ne peut ni refuser ni annuler n'est pas rendue.
- Le refus part sans motif codé : l'agent ne l'a pas choisi. La fiche de la demande garde le refus motivé.
- « Loué » et « Vendu » passent donc toujours par le dialogue de confirmation (TCK-3536), au lieu de partir en un geste depuis le menu « ⋯ ».
- L'avertissement sur un bien `rented` ne concerne que la candidature, pas l'offre d'achat : un bien loué se vend.
- Les séjours ne sont pas dans la liste : la décision nomme les candidatures, les offres et les visites.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] API : `GET /api/properties/{property}/open-requests` (`properties.open-requests`), pour qui peut modifier le bien ; `DemandesOuvertes::reservations()`.
- [x] API : `GestesDeLaReservation::conflitALaConfirmation()` refuse une offre d'achat sur un bien `sold` (`booking.property_unavailable`, 422), `abilities.confirm` compris.
- [x] Front : `PasserLeBienDialog` sert « Loué » et « Vendu », montre les demandes ouvertes, aucune cochée d'avance ; les menus de la liste et de la fiche l'ouvrent.
- [x] Front : accepter une candidature sur un bien « Loué » affiche un avertissement ; le geste reste.

## Critères d'acceptation

- [x] Offre sur un bien vendu → 422 et geste absent.
- [x] Candidature sur un bien loué → avertissement, confirmation 200.
- [x] `unavailable`, `under_maintenance` → inchangés.
- [x] Changement de statut → les demandes ouvertes sont servies, aucune n'est close d'office.
- [x] Une clôture refusée → dite sous sa ligne, statut inchangé.

## Hors périmètre

- La question de disponibilité posée au bailleur (« loué », « vendu ») garde son geste direct.
- Le refus d'une visite ou d'une candidature sur un bien `rented` : écarté par le porteur.

## Notes d'implémentation

- Ablation : la règle `sold`, le filtre du droit de clore, la boucle sur les seules cochées, l'arrêt sur une clôture refusée, le passage du menu par le dialogue ou l'avertissement, retirés → rouge chaque fois ; remis, vert.
- Le contenu du dialogue ne se monte qu'ouvert : la lecture des demandes ne part pas pour chaque ligne de la liste.
