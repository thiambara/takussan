---
id: TCK-4077
title: "Le locataire de plusieurs agences voit, pour chacune, ce qu'il doit et comment le payer"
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-377--des-baux-chez-plusieurs-agences-rendus-en-une-seule-valeur"
tags: [api, front, paiements, pistes]
---

## Objectif utilisateur

Un locataire de plusieurs agences paie la bonne agence, au bon montant, par ses propres moyens.

## Contexte

Réf : **P377.01**, **P377.02**, **P377.03**, **P377.04** du fichier de pistes. `GET /api/me/rent-summary` additionnait tous les baux mais ne rendait l'agence et les moyens que d'un seul.

## Contraintes strictes (métier)

- Les clés existantes du résumé gardent leur forme.
- Le total reste calculé par l'API.

## Delta à produire

- [x] Résumé : `agencies[]` (montant à régler, moyens, baux, bail en cours) et `items[].property_title`.
- [x] `lease` est le bail sans échéancier sous `none` ; `online_means` suit l'échéance à payer.
- [x] Feuille « Comment payer », tête, « Mon bail », « Mon logement », retour de paiement et demande envoyée lisent la bonne agence.

## Critères d'acceptation

- [x] AC1 — Deux agences, un dû chez chacune → deux blocs, chacun son montant et son numéro.
- [x] AC2 — Paiement à rembourser sur le bail B → téléphone de l'agence B.
- [x] AC3 — Un seul bail → écran inchangé.

## Hors périmètre

- « Mon logement » montre toujours un seul bail ; les autres sont dans « Mes baux ».
