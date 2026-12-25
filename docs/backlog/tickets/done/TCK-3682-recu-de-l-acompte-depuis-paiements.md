---
id: TCK-3682
title: "Le reçu d'un paiement de réservation se télécharge depuis « Paiements » et la page de retour"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#6-bookingpayment"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-320--facture-ou-acompte-de-réservation-payé-en-ligne-sans-avis-ni-reçu"
tags: [front, payments, booking, pistes]
---

## Objectif utilisateur

Le client qui a payé un acompte, un solde ou une caution de réservation retrouve son reçu là où il voit ce paiement, sans chercher la fiche de la réservation.

## Contexte

Réf : **P320.06** du fichier de pistes. La spec promet ce reçu (TCK-593) et l'API le sert, mais seule la fiche de la réservation y menait : TCK-2650 avait écrit que la réservation « n'a pas de justificatif ».

## Décision du porteur (déléguée)

> le reçu PDF qui existe déjà (`GET /api/booking-payments/{id}/receipt`) se télécharge aussi depuis l'historique de « Paiements » et depuis la page de retour, pour un paiement de réservation `paid` seulement. Dans l'historique : le bouton de la caution (« Reçu » au téléphone, « Reçu PDF » au bureau), et le libellé « Réservation » devient un lien vers `/app/bookings/{booking_id}`. Sur la page de retour : « Télécharger le reçu », à la place et dans la forme de « Télécharger la quittance » ; reste : le lien vers la réservation depuis la page de retour (`verify` ne rend pas `booking_id`), et le reçu sur « Derniers paiements » de l'accueil (`DerniersPaiements.tsx`)

## Reste à faire

> le lien vers la réservation depuis la page de retour (`verify` ne rend pas `booking_id`), et le reçu sur « Derniers paiements » de l'accueil (`DerniersPaiements.tsx`)

## Contrat de données

Existant, inchangé : `GET /api/booking-payments/{id}/receipt` (PDF, 422 hors `paid`), `GET /api/payments/history` (`source`, `booking_id`), et `verify`.

## Direction UX / Artistique

Le même bouton que la caution et la quittance, aux mêmes places. Le lien reste sobre : le texte de la ligne, souligné au survol et au focus.

## Contraintes strictes (métier)

- Aucun reçu proposé hors du statut `paid` rendu par le serveur.
- Aucun reçu de réservation pour une facture ni pour un loyer.

## Delta à produire

- [x] Historique : reçu de la ligne de réservation payée, et libellé qui mène à la réservation.
- [x] Page de retour : « Télécharger le reçu » d'un paiement de réservation confirmé.
- [x] Libellé `fr` et `en`, le texte français en `wo`.
- [x] Tests des deux composants.

## Critères d'acceptation

- [x] AC1 — Une ligne de réservation payée offre « Reçu » (téléphone) et « Reçu PDF » (bureau), qui demandent `/api/booking-payments/{id}/receipt`.
- [x] AC2 — Une ligne de réservation en attente, annulée ou remboursée n'offre aucun reçu.
- [x] AC3 — « Réservation » mène à `/app/bookings/{booking_id}` ; sans `booking_id`, c'est un texte.
- [x] AC4 — Au retour d'un paiement de réservation confirmé, « Télécharger le reçu » demande le même PDF ; une facture confirmée n'offre rien, un loyer garde sa quittance.

## Hors périmètre

- Le reçu d'un paiement remboursé (P320.03) et le justificatif d'une facture (P320.05), à valider.
- Le contenu du PDF (P320.07).

## Notes d'implémentation

- Le lien « Réservation » ne dépend pas du statut : une ligne en attente ou annulée mène aussi à sa fiche.
- Ablations : condition `paid` retirée de l'historique → AC2 rouge (4 cas) ; condition « confirmé » retirée du retour → 3 cas rouges.
