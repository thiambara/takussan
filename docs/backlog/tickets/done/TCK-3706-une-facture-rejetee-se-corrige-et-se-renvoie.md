---
id: TCK-3706
title: "Une facture d'intervention rejetée se corrige et se renvoie"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#77-serviceproviderbill-"
  adr:
    - "docs/adr/0120-la-facture-du-prestataire-nait-en-brouillon-et-les-devis-concurrents.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [api, front, payments, notifications, pistes]
---

## Objectif utilisateur

Le prestataire apprend que sa facture est rejetée et pourquoi, la corrige et la renvoie à l'agence.

## Contexte

Réf : **P314.01** du fichier de pistes. `rejected` était un état final : `submit` rendait 422 `not_draft`, aucun avis ne partait, et une intervention close ne pouvait plus être payée.

**Décision du porteur** : validé — le prestataire reçoit l'avis du rejet avec son motif, corrige sa facture et la renvoie (`rejected` → `pending_validation`) ; l'agence garde seule la validation ; journal ; tests : rejet → avis avec motif ; renvoi par son auteur → à valider ; par un autre → 403 ; facture payée ou imputée → 409 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/service-provider-bills/{id}/submit` accepte aussi `rejected`.
- `GET /api/service-provider-bills?filter[status]=rejected&include=abilities` : `abilities.submit`, neuf.
- Avis `service_provider_bill.rejected` {reference, amount, request, reason}, cible `/app/maintenance`.

## Contraintes strictes (métier)

- Seul le prestataire de la facture la renvoie ; l'agence garde seule la validation.
- Une demande n'a qu'une facture ouverte : une facture rejetée puis remplacée ne se renvoie pas (409 `replaced`).
- Payée ou imputée : 409 `already_settled`.

## Delta à produire

- [x] Renvoi depuis `rejected`, sous verrou, qui vide le motif et la décision.
- [x] Ligne de journal `service_provider_bill.resubmitted`, qui garde le motif du rejet.
- [x] Avis de rejet au prestataire, avec le motif.
- [x] « À corriger · n » sur « Mes interventions », avec le motif et la saisie préremplie.

## Critères d'acceptation

- [x] AC1 — Rejet → avis au prestataire, avec le motif.
- [x] AC2 — Renvoi par son prestataire → `pending_validation`, montant corrigé.
- [x] AC3 — Renvoi par un autre → 403.
- [x] AC4 — Facture payée ou imputée → 409.
- [x] AC5 — Facture remplacée par une autre → 409, et non proposée à l'écran.

## Hors périmètre

- La validation d'une facture rejetée par l'agence.
- L'ADR-0120, s'il doit dire ce retour de `rejected` : il est fermé à l'agent.

## Notes d'implémentation

- `abilities.submit` se lit en une requête pour toute la page (`whereReplaced`), pas une par ligne.
- Ablations API : `rejected` refusé au renvoi → 2 rouges ; avis retiré → 1 ; garde « remplacée » retirée → 1 ; motif gardé au renvoi → 1. Front : filtre sur `abilities.submit` retiré → 1 rouge.
