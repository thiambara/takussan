---
id: TCK-4073
title: "Le même dû et la même entrée d'un écran au suivant"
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-373--la-même-somme-calculée-deux-fois-sur-un-parcours"
tags: [api, front, paiements, baux, pistes]
---

## Objectif utilisateur

Une somme annoncée à une personne reste la même à l'écran suivant.

## Contexte

Réf : **P373.01**, **P373.02**, **P373.03** du fichier de pistes. L'accueil public, la salle du bail et le formulaire de bail refaisaient un calcul que l'API ou une autre page faisait autrement.

## Contraintes strictes (métier)

- La page « Paiements » et `GET /api/me/rent-summary` font foi pour le dû du locataire.
- Un bail payé au mois ne change pas.

## Delta à produire

- [x] `moisDeLaPremiereEcheance()` au « Total à l'entrée » du formulaire de bail.
- [x] « Mon espace » et la carte de rappel lisent le résumé des paiements.
- [x] `due_summary` rend `late_fees_outstanding_amount` et `next_due.payment_type`.
- [x] Le tableau de bord du locataire rend le reste dû d'une échéance.

## Critères d'acceptation

- [x] AC1 — Bail au trimestre à 300 000 F → 900 000 F de loyer à l'entrée.
- [x] AC2 — Loyer en retard et sa pénalité → le même total dans « Mon espace » et « Paiements ».
- [x] AC3 — Pénalité due sur un loyer payé → la salle du bail dit le montant, pas « Rien à régler ».

## Hors périmètre

- Faire servir par l'API l'aperçu de la première facture d'un bail.
