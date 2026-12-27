---
id: TCK-3732
title: "Le séjour et la visite d'une agence fermée où il n'y a plus personne ne se paient ni ne se rappellent plus"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3730, TCK-3603]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#6-bookingpayment"
    - "docs/models-spec.md#17-propertyvisit-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, front, booking, visit, notifications, agency, pistes]
---

## Objectif utilisateur

Le client d'une agence fermée ne verse pas d'acompte pour un séjour que personne n'accueillera, et apprend la veille que sa visite n'est pas assurée.

## Contexte

Réf : **P318.04** du fichier de pistes. Seule une agence `suspended` était regardée. Une agence passée `inactive`, sans personnel ni bailleur, laissait ouvrir le paiement et rappelait la visite. La règle est au point 4 de l'amendement du 2026-12-25 de l'ADR-0048.

## Décision du porteur

> quand l'agence n'a plus ni personnel actif ni bailleur, l'acompte d'un séjour ne s'ouvre plus et le rappel de visite est remplacé par l'avis qu'elle n'est pas assurée ; tests : ouverture de l'acompte → refus codé ; veille de visite → avis de visite non assurée ; agence avec bailleur actif → inchangé ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0048, amendée par la session

## Contrat de données

Refus 422 `booking_payment.agency_closed` sur `POST /api/bookings/{id}/payments` et `POST /api/booking-payments/{id}/initiate` ; `abilities.pay` faux sur le séjour et sur sa ligne. Avis `visit.agency_closed` (`property`, `scheduled_at`).

## Contraintes strictes (métier)

- Un bailleur actif suffit : rien ne change.
- Un paiement déjà fait chez l'opérateur s'encaisse encore : ni le webhook ni la vérification ne passent par ce refus.
- Le client annule toujours son séjour ou sa visite.
- Textes en `fr` et `en` ; `wo` porte le texte français.

## Delta à produire

- [x] `PresenceDansLAgence::fermeeSansPersonne()`.
- [x] `GestesDeLaReservation::sejourSansPersonne()`, lu par la création, l'ouverture en ligne et les droits rendus.
- [x] `NotificationCode::VisitAgencyClosed` et ses textes, API et front.
- [x] `SendPropertyVisitReminders` : cet avis à la place du rappel, un par créneau.
- [x] Tests : `AgenceFermeeSansPersonneTest`, `FormeDesDatesDeNotificationTest`.

## Critères d'acceptation

- [x] AC1 — Agence fermée sans personnel ni bailleur : création et ouverture de l'acompte refusées avec leur code, aucun appel à l'opérateur, annulation permise.
- [x] AC2 — Bailleur actif, ou personnel actif : le séjour se paie.
- [x] AC3 — Veille de la visite : un seul avis de visite non assurée, aucun rappel.
- [x] AC4 — Bailleur actif : rappel inchangé.

## Hors périmètre

- La candidature et l'offre d'achat : la décision nomme l'acompte d'un séjour.
- L'avis d'une demande expirée, qui propose encore une nouvelle demande.
- L'annulation d'office des séjours et des visites d'une agence fermée.

## Notes d'implémentation

- Hypothèse : le refus vaut pour tout paiement du client sur le séjour, solde compris, et pour un checkout déjà ouvert mais pas payé.
- L'avis partage la marque de `visit.agency_suspended` : un créneau ne reçoit qu'un des deux.
- Ablations : code absent → AC1 et AC3 rouges ; condition « ni bailleur » retirée → AC2 et AC4 rouges ; refus de `reserveInitiation` retiré → AC1 rouge (409 générique au lieu du code).
