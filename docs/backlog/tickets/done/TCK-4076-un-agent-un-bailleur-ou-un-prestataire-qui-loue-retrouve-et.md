---
id: TCK-4076
title: "Un agent, un bailleur ou un prestataire qui loue retrouve et paie son loyer"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-376--qui-tient-un-profil-et-loue-aussi-un-logement"
tags: [api, front, paiements, navigation, pistes]
---

## Objectif utilisateur

Qui tient un profil professionnel et loue un logement voit son loyer et le paie sans changer d'espace.

## Contexte

Réf : **P376.01**, **P376.02** du fichier de pistes. Le menu et l'accueil ne suivaient que le profil actif ; les liens « Payer » ouvraient l'argent de l'agence.

## Contraintes strictes (métier)

- `/app/payments` garde son sens pour chaque profil.
- `filter[as_payer]` et `filter[as_customer]` ne font que réduire ce que l'API rend déjà.

## Delta à produire

- [x] Page `/app/payments/mine` et entrée « Mes paiements » du menu.
- [x] `hrefDeMesPaiements` pour la carte de message, le bandeau du bail, le retour de paiement et l'accueil.
- [x] `filter[as_payer]=1` sur l'historique, `filter[as_customer]=1` sur les factures.
- [x] Carte du loyer et liste d'entrée à l'accueil.

## Critères d'acceptation

- [x] AC1 — Agent locataire → entrée « Mes paiements », historique de ses seuls loyers.
- [x] AC2 — Loyer dû → carte à l'accueil ; rien de dû → rien.
- [x] AC3 — Locataire simple → menu et liens inchangés.

## Hors périmètre

- Le compte à un seul rôle de locataire garde `/app/payments`.
