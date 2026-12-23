---
id: TCK-3180
title: "La vérification d'un paiement connecté passe en POST, et son débit est borné"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-264--routes-get-qui-écrivent"
tags: [paiement, impersonation, securite, pistes]
---

## Objectif utilisateur

Un opérateur en consultation ne solde aucun paiement, et personne n'épuise le quota de l'agence chez son fournisseur.

## Contexte

Réf : **P264.01** du fichier de pistes.

**Décision du porteur** : « la vérification d'un paiement connecté passe en `POST`, donc refusée sous impersonation, et l'ancien `GET` disparaît ; l'écran de retour de paiement suit ; le balayage remplit `paymentType` et `paymentId` et rougit sur toute écriture hors `personal_access_tokens` ; à livrer avec P264.05 »

Réf : **P264.05**, même route, même correctif.

**Décision du porteur** : « un limiteur `payment-verify`, 12 par minute par compte et par paiement, et 30 par minute par compte ; au-delà, 429 et aucun appel sortant ; aucun texte neuf ; à livrer avec P264.01 »

## Contrat de données

- `POST /api/{paymentType}/{paymentId}/verify`, même réponse qu'avant. `GET` et `HEAD` : 405.

## Contraintes strictes (métier)

- L'écran de retour garde son rythme (15 s pendant 2 min) et sa borne de temps par appel (30 s).

## Delta à produire

- [x] Route en `POST`, sous le limiteur `payment-verify`.
- [x] `useVerifyPayment` interroge en `POST`.
- [x] Le balayage d'impersonation remplit `paymentType` et `paymentId`, avec un checkout Wave réglé.

## Critères d'acceptation

- [x] AC1 — Sous impersonation, aucune lecture balayée n'écrit, échéance réglée chez Wave comprise.
- [x] AC2 — `GET` et `HEAD` : 405, aucun appel au fournisseur.
- [x] AC3 — La 13e vérification d'un même paiement dans la minute : 429, aucun appel sortant ; un autre paiement passe.
- [x] AC4 — La 31e d'un même compte, tous paiements confondus : 429 ; un collègue passe.
- [x] AC5 — Le front envoie un `POST`, et relance après une vérification figée.

## Hors périmètre

- Le quota réel des fournisseurs, non mesuré.

## Notes d'implémentation

- Ablations, une rouge chacune : retour en `GET` (le balayage nomme six tables écrites), chacune des deux bornes.
- En `POST`, la vérification passe sous les gardes d'écriture, comme `initiate` : 423 pour un membre d'une agence
  suspendue, refus en maintenance. Le webhook, lui, solde toujours.
- `PlatformAnyRouteExempt` : `verify` y est rangée comme `initiate`, sans second facteur, soit le régime qu'elle avait en `GET`.
- `apiRequest` ne borne que les `GET` : le hook pose lui-même la borne de 30 s, sans quoi un appel figé suspendait
  l'interrogation (TCK-1299).
