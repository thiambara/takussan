---
id: TCK-3468
title: "L'acompte d'un séjour se paie une fois la demande acceptée"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-1914, TCK-3007]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  adr:
    - "docs/adr/0102-une-reservation-porte-sa-nature.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-280--guides-publics--ce-quils-disent-de-takussan-face-au-code"
tags: [back, front, reservation, paiement, pistes]
---

## Objectif utilisateur

Le client qui demande un séjour n'avance rien tant que personne ne l'a accepté, comme le guide, le tunnel et la fiche le lui disent.

## Contexte

Réf : **P280.04** du fichier de pistes. Une demande `pending` se payait (P170.01, TCK-1914) alors que tous les textes disent le contraire ; refusée ensuite, elle laissait un acompte `paid` à rembourser. Critère accordé : V1 et V7.

## Décision du porteur

> le client ne paie l'acompte d'un séjour qu'une fois la demande acceptée (`confirmed`) : `abilities.pay`, la route de paiement et le lien porteur jugent la même règle ; un paiement déjà ouvert ou soldé sur une demande `pending` au moment de la livraison suit son cours ; les textes et le guide, qui disent déjà cette règle, ne changent pas ; revient sur P170.01 pour le séjour seulement ; tests : séjour `pending` → `abilities.pay` faux et refus codé, `confirmed` → 201, candidature et visite inchangées

## Hypothèses (mode sans humain)

- **« Déjà ouvert » se reconnaît sans date de livraison** : la ligne a été créée par le client, ou un checkout a été émis dessus. Depuis la règle, ni l'un ni l'autre ne peut naître sur un séjour en attente ; ce qui existe est donc antérieur.
- Une ligne attendue saisie par le personnel sur une demande, sans checkout, attend l'acceptation : la laisser s'ouvrir contournerait la règle.
- Le personnel enregistre toujours un paiement reçu sur une demande en attente (TCK-1916, non visé).
- « Le lien porteur » : aucun lien porteur ne paie une réservation aujourd'hui (ils visent les loyers). Il jugerait la même règle, par `PaymentGatewayService::isPayable`.
- Un bien supprimé garde son propre code, dit avant celui-ci.

## Delta à produire

- [x] `Booking::isPayableByCustomer()` : un séjour `pending` en sort ; `sejourAAccepter()`.
- [x] `GestesDeLaReservation` : refus `booking_payment.booking_not_confirmed`, et `attendLAcceptation()` par paiement.
- [x] `PaymentGatewayService` : `isPayable()` et l'initiation (422 avant le 409 « déjà réglé », qui serait faux).
- [x] Libellé du code en `fr`, `en`, `wo` (texte français, pause du wolof).
- [x] « Mes réservations » n'appelle plus à payer un séjour en attente (`appel-du-client.ts`).
- [x] Tests : `BookingPaymentBookingStatusTest`, `BookingGestesTest`, `DemandeSurUnBienSupprimeTest`, `appel-du-client.tck-2879.test.ts`.

## Critères d'acceptation

- [x] AC1 — Séjour `pending` : `abilities.pay` faux, création 422 codée, aucune ligne écrite.
- [x] AC2 — Séjour `confirmed` : `abilities.pay` vrai, 201.
- [x] AC3 — Une ligne du client, ou un checkout déjà émis, sur une demande `pending` s'ouvre encore.
- [x] AC4 — Candidature et offre : réponses inchangées.

## Hors périmètre

- Les textes et le guide, qui disaient déjà cette règle ; `docs/features.md` ; les visites, qui n'ont pas de paiement.

## Notes d'implémentation

- Rouge avant correctif : 2 cas de l'API, 1 du front. Ablations : règle du séjour retirée → 1 rouge ; exception du paiement déjà ouvert retirée → 2 rouges ; règle par ligne retirée → 1 rouge.
- Quatre classes de paiement créaient leur réservation au statut par défaut (`pending`) pour éprouver autre chose : elles la créent `confirmed`.
- Une ligne close (`paid`, `refunded`, `cancelled`) n'« attend » rien : son refus reste le 409 `payment.not_payable`.
