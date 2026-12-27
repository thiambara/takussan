---
id: TCK-4049
title: "Un acompte payé en ligne : l'échec tient à l'essai, et le dû à la réservation"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  adr:
    - "docs/adr/0160-un-acompte-en-ligne-l-echec-tient-a-l-essai-le-du-a-la-reservation.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-353--échec-ou-expiration-dun-paiement-en-ligne-dacompte"
tags: [api, front, paiements, reservations, migration, pistes]
---

## Objectif utilisateur

Le client qui paie un acompte en ligne lit le vrai état de son essai, ne paie jamais deux fois sans que l'agence le sache, et peut changer de moyen de paiement après un échec.

## Contexte

Réf : **P353.01**, **P353.02**, **P353.03**, **P353.04**, **P353.05**, **P353.06**, **P353.07** du fichier de pistes. L'échec d'un essai marquait l'acompte entier `failed`, une seconde demande créait une seconde ligne, et un trop-perçu ne se voyait nulle part.

## Décision du porteur

> **P353.01** — ADR-0160, point 1 et « Reprise des données », à livrer en premier : l'échec d'un acompte s'écrit sur son checkout (`last_failed_at`), et la ligne reste `pending`, comme un loyer (TCK-593) ; `verify` et la page de retour suivent le checkout courant ; migration : un acompte `failed` d'une réservation fermée passe `cancelled`, celui dont une autre ligne de même nature est payée ou en attente aussi, les autres reviennent à `pending`, sans toucher une ligne payée ; tests : échec d'un ancien checkout → ligne `pending`, `verify` rend `pending` ; nouvel essai après échec → la page ne dit pas « Paiement non abouti » ; échec du checkout courant → dit, et « Réessayer » offert ; chaque cas de la migration ; `PaymentSupervisionTest` suit la règle ; textes en `fr` et `en`, texte français en `wo`
>
> **P353.02** — ADR-0160, point 2, après P353.01 : la demande d'acompte ou de solde du client reprend, sous le verrou de la réservation, la ligne ouverte de même nature au lieu d'en créer une ; tests : échec puis « Payer l'acompte » → la même ligne ; deux demandes, à la suite et en même temps → une seule ligne ; ligne déjà payée et solde dû → une ligne neuve ; caution → à part ; textes en `fr` et `en`, texte français en `wo`
>
> **P353.03** — ADR-0160, points 4 et 5 : enregistrer un paiement à la main pendant qu'un checkout est ouvert sur la réservation rend 409, avec le passage outre motivé et journalisé du loyer ; au règlement en ligne, si rien n'est plus dû, la somme entière est inscrite en doublon ; s'il reste moins que la somme, la ligne est soldée et la seule part en trop est inscrite en doublon ; dans les deux cas, une tâche s'ouvre, et la part en trop n'est pas reversée ; tests : checkout ouvert → 409, puis 201 avec motif ; séjour de 100 000 soldé puis 30 000 payés en ligne → doublon de 30 000, 100 000 reversables ; 80 000 encaissés puis 30 000 → doublon de 10 000 ; textes en `fr` et `en`, texte français en `wo`
>
> **P353.04** — ADR-0160, point 3 : `isPayable` exige un reste dû sur la réservation pour un acompte et un solde, donc l'aptitude de la ligne, le bouton et « Réessayer » se ferment, et l'initiation rend 409 ; une caution attendue reste payable ; tests : séjour soldé → ligne non payable, initiation refusée, bouton absent ; reste dû → payable ; caution attendue sur un séjour soldé → payable ; textes en `fr` et `en`, texte français en `wo`
>
> **P353.05** — ADR-0160, point 6 : l'annulation, le refus et l'expiration d'une réservation annulent ses lignes `failed` comme ses lignes `pending`, et un paiement qui arrive ensuite est inscrit en doublon, avec sa tâche, sans entrer au reversement ; les lignes existantes suivent la migration de P353.01 ; tests : les trois fermetures de `ClosedBookingPendingPaymentTest` avec une ligne `failed` puis un paiement tardif → doublon, une tâche, 0 reversable ; textes en `fr` et `en`, texte français en `wo`
>
> **P353.06** — ADR-0160, point 7, après P353.01, pour le loyer, l'acompte et la facture : après un échec, le même fournisseur garde sa session ; un autre fournisseur fait d'abord expirer la session Wave (`POST /v1/checkout/sessions/:id/expire`), puis ouvre la sienne ; expiration refusée, sans réponse ou non offerte par le fournisseur → le 409 reste, avec un texte qui dit qu'un paiement est peut-être encore en cours et quand réessayer ; tests, par pièce : échec puis autre fournisseur → session expirée puis nouveau checkout ; expiration refusée → 409, aucun second checkout ; même fournisseur → même session ; session déjà payée → aucun second checkout ; textes en `fr` et `en`, texte français en `wo`
>
> **P353.07** — ADR-0160, point 8, après P353.01 : la file de la console lit `last_failed_at` pour un acompte comme pour un loyer, et n'y garde pas un acompte payé depuis, sur la même ligne ou sur une autre de même nature ; aucun avis au client à chaque échec ; tests : échec puis paiement sur une autre ligne → absent de la file ; note écrite après l'échec → date inchangée ; même scénario pour un loyer et un acompte → même compte ; échec par webhook → aucun avis

## Contraintes strictes (métier)

- ADR-0160 : l'échec s'écrit sur le checkout, jamais sur la ligne ; le dû se juge sur la réservation.
- Ordre des verrous : la réservation, puis ses paiements.
- Aucun avis au client à chaque échec.

## Delta à produire

- [x] `PaymentGatewayService` : échec tracé sur le checkout pour l'acompte et la facture ; `attempt_failed`, `excess_refund_pending`, `already_settled` dans la réponse de `verify`.
- [x] Après un échec : même fournisseur → même session ; autre fournisseur ou autre montant → `PaymentDriverContract::expire()` (Wave), puis la nouvelle ; sinon 409 `payment.failed_checkout_still_open`.
- [x] `BookingPaymentService::demanderParLeClient()` : la ligne ouverte de même nature est reprise, sous le verrou de la réservation.
- [x] Encaissement à la main : 409 `payment.checkout_in_progress`, ou `override_open_checkout` avec `override_reason`, journalisé.
- [x] Trop-perçu : doublon entier (ligne `cancelled`) ou part `excess` (ligne soldée au reste dû), avis `payment.duplicate_booking_overpaid`, tâche ouverte et close au remboursement.
- [x] `isPayable()` et `amountDue()` bornés par le reste dû ; `Booking::cancelPendingPayments()` ferme aussi les lignes `failed`.
- [x] File de la console : date de l'échec lue sur le checkout, paiement abouti depuis retiré.
- [x] Migration `2026_12_27_353010` : reprise des lignes `failed`.
- [x] Écrans : page de retour, « Enregistrer un paiement » avec passage outre, message de l'essai encore ouvert.

## Critères d'acceptation

- [x] AC1 — Échec du checkout courant → ligne `pending`, `verify` dit l'essai échoué ; échec d'un ancien → rien ; nouvel essai → plus « non abouti ».
- [x] AC2 — Échec puis « Payer l'acompte », ou deux demandes → une seule ligne ; acompte payé → une ligne de solde neuve ; caution à part.
- [x] AC3 — Checkout ouvert → 409, 201 avec motif ; séjour de 100 000 soldé puis 30 000 en ligne → doublon de 30 000 et 100 000 reversables ; 80 000 puis 30 000 → part en trop de 10 000.
- [x] AC4 — Séjour soldé → ligne non payable, 409 à l'initiation ; caution attendue → payable.
- [x] AC5 — Ligne `failed` d'une réservation fermée, payée ensuite → doublon, une tâche, 0 reversable.
- [x] AC6 — Échec puis autre fournisseur → session expirée puis nouveau checkout ; expiration refusée → 409 et aucun second checkout.
- [x] AC7 — Échec puis paiement sur une autre ligne → absent de la file de la console ; note écrite après l'échec → date inchangée.

## Hors périmètre

- `failed` reste lu pour l'historique et pour les restitutions de caution.
- Orange Money et Lemon Squeezy n'offrent pas de fermer une session : leur 409 reste.
