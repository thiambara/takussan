---
id: TCK-3712
title: "Confirmer la décision d'un devis avec son montant, et la reprendre avant les travaux"
status: done
phase: P2
family: maintenance
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models: []
  adr:
    - "docs/adr/0037-plafond-de-travaux-du-bailleur.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [api, front, maintenance, notifications, pistes]
---

## Objectif utilisateur

Un devis approuvé ou refusé d'un clic de trop se rattrape tant que rien n'a commencé.

## Contexte

Réf : **P314.07** du fichier de pistes. « Approuver » partait au premier clic, et `approved` n'avait que `in_progress` et `cancelled` pour suites : une erreur obligeait à annuler l'intervention.

**Décision du porteur** : validé — approuver ou refuser un devis demande une confirmation qui redit le montant ; la décision se reprend ensuite (`approved` ou `rejected` → `quote_submitted`) tant que les travaux n'ont pas commencé, par qui pouvait décider, avec journal et avis au prestataire ; tests : reprise avant les travaux → nouvelle décision possible ; travaux commencés → 409 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/maintenance-requests/{id}/quote/reopen` → `quote_submitted`, sans décision ni motif ; 409 `maintenance.works_started` une fois les travaux commencés ; 422 `maintenance.status_transition_invalid` sans décision à reprendre.
- `abilities.can_reopen_quote`.
- Avis `maintenance_quote.reopened` au prestataire ; événement `maintenance.quote_reopened` dans le fil, qui attend une décision.
- Journal `quote.reopened` : décision d'avant, son auteur, sa date, son motif.

## Contraintes strictes (métier)

- Qui pouvait décider : au-delà du plafond de travaux (ADR-0037), un devis approuvé, ou refusé par le bailleur, ne se reprend que par lui.
- Le prestataire ne remplace pas un devis approuvé.

## Delta à produire

- [x] Le geste, sa règle, son avis, son journal et son événement de fil.
- [x] Une confirmation qui redit le montant avant d'approuver, sur les trois écrans : fiche, décision du bailleur, carte du fil.
- [x] Le montant au-dessus du motif de refus, dans les deux formulaires.
- [x] « Reprendre la décision » sur la fiche.

## Critères d'acceptation

- [x] AC1 — Approuvé puis repris → une nouvelle décision est possible.
- [x] AC2 — Refusé puis repris → le motif quitte la fiche et reste au journal.
- [x] AC3 — Travaux commencés → 409.
- [x] AC4 — L'agence ne reprend pas l'accord du bailleur au-delà du plafond → 403.
- [x] AC5 — Aucune requête avant la confirmation.

## Hors périmètre

- Reprendre une décision une fois les travaux commencés : l'annulation reste la voie.

## Notes d'implémentation

- `approved → quote_submitted` ouvrait aussi `quote/submit` au prestataire : `submitQuote` le refuse, un test le garde.
- `ConfirmerLeDevis` ne porte aucun texte : l'espace `maintenance` n'est pas servi dans le fil.
- Un devis dont la validité est passée se reprend, mais ne s'approuve plus (`maintenance.quote_expired`).
- Ablations API : garde de `submitQuote`, 409, plafond du bailleur, avis — chacune rouge. Front : envoi direct sans confirmation, sur la fiche et chez le bailleur → rouge.
