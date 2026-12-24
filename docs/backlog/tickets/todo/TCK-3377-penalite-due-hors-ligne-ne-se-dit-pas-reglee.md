---
id: TCK-3377
title: "Le lien d'une pénalité encore due ne se dit plus réglé quand l'agence ne l'encaisse plus en ligne"
status: doing
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2778]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [paiements, penalites, front, pistes]
---

## Objectif utilisateur

Le locataire qui ouvre le lien de sa pénalité de retard lit qu'elle reste due, et comment la régler à l'agence, tant qu'elle n'est pas payée.

## Contexte

Réf : **P283.01** du fichier de pistes, `retenu · autonome` (A1 : TCK-2778 écrit les trois états de la page). `amount_due` vaut 0 dès qu'aucun fournisseur n'encaisse la pénalité ; la page en déduisait « réglée ».

## Contrat de données

`GET /api/pay/{jeton}`, inchangé : `late_fee_paid_at`, `late_fee_outstanding`, `providers`, `amount_due`.

## Contraintes strictes (métier)

- Aucun montant recalculé, aucun changement de l'API, aucun texte neuf.

## Delta à produire

- [ ] `PayLinkReception` : « réglée » se juge sur `late_fee_paid_at` ou `late_fee_outstanding` à 0 ; sans fournisseur, le montant affiché est `late_fee_outstanding`.
- [ ] Test de l'API qui fige la réponse servie, réglage coupé puis intégration désactivée ; le test de la page part de cette réponse.

## Critères d'acceptation

- [ ] AC1 — Pénalité due, réglage de l'agence coupé : la page dit « Pénalité à régler à l'agence », le montant dû et les moyens de l'agence, jamais « réglée ».
- [ ] AC2 — Même chose quand l'intégration de paiement est désactivée.
- [ ] AC3 — Pénalité réglée : la page le dit toujours, avec sa date.

## Hors périmètre

- La commission, le seuil et les relances (P283.02 à P283.05), réservés au porteur.

## Notes d'implémentation

_(à remplir par implementing-specs)_
