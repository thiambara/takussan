---
id: TCK-4065
title: "Deux devises ne s'additionnent plus, et un coût sans devis est dans la devise de l'agence"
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
    - "docs/features.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-365--les-sommes-écrites-sans-leur-devise"
tags: [api, front, paiements, maintenance, devise, pistes]
---

## Objectif utilisateur

Aucun total, seuil ou relevé ne mêle deux devises.

## Contexte

Réf : **P365.01**, **P365.02**, **P365.03**, **P365.04** du fichier de pistes. Quatre calculs prenaient la devise de la première ligne, ou le franc par défaut.

## Contraintes strictes (métier)

- Aucune conversion : chaque devise se dit à part.
- Une seule devise → l'affichage ne change pas.

## Delta à produire

- [x] Récapitulatif quotidien de l'agent par devise.
- [x] `GET /api/me/rent-summary` rend `other_currencies`, au total et par agence ; les écrans du locataire disent chaque devise.
- [x] `CurrencyUnit` est la seule règle de la devise d'une intervention.
- [x] Plafond de travaux : une autre devise demande l'accord du bailleur.

## Critères d'acceptation

- [x] AC1 — 900 € et 300 000 F en retard → deux montants.
- [x] AC2 — Coût de 120,50 € sans devis dans une agence en euros → 120,50 € et une facture en euros.
- [x] AC3 — 9 000 € de travaux sous un plafond en francs → accord demandé.

## Hors périmètre

- Convertir une devise dans une autre.
