---
id: TCK-3863
title: "Un bail sans date de fin n'annonce plus une indemnité de départ que personne ne facture"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  adr:
    - "docs/adr/0042-preuve-de-consentement-a-la-signature-du-bail.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-333--ce-que-lécran-ou-le-document-dit-dune-colonne-vide-face-à-ce-que-le-service-applique"
tags: [api, front, leases, pdf, argent, pistes]
---

## Objectif utilisateur

Le locataire et le bailleur d'un bail sans terme savent qu'un départ demande un préavis, et rien de plus.

## Contexte

Réf : **P333.02** du fichier de pistes. Le contrat et la fiche annonçaient « 2 mois de loyer au plus », le service facturait 0, et le dialogue de départ se taisait.

## Décision du porteur

> un bail sans date de fin ne porte pas d'indemnité de départ, seul le préavis s'applique ; le calcul ne change pas ; le contrat à imprimer, la fiche et le dialogue de départ le disent, au lieu d'annoncer des mois d'indemnité ou de ne rien montrer ; une seule fonction répond pour tous ; un contrat déjà signé ou envoyé à signature n'est pas réécrit et ses empreintes ne changent pas ; une date de fin ajoutée ensuite rend l'indemnité prévue au bail ; tests : bail sans fin à 2 mois → contrat, ressource et dialogue disent « aucune indemnité », pénalité 0 ; avec une fin à un an → 800 000 comme aujourd'hui ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/leases/{id}` rend `early_termination_penalty_applies` (booléen, au détail seul). `early_termination_penalty_months` reste la valeur prévue au bail : la feuille « Modifier les termes » la relit.

## Contraintes strictes (métier)

- Un contrat figé est servi octet pour octet (ADR-0042 § 1).
- Une vente n'a aucune indemnité, comme avant.

## Delta à produire

- [x] `EarlyTerminationService::penaltyApplies()`, lu par le calcul, le contrat et la ressource.
- [x] Carte « Durée », gestes du bail et dialogue de départ.

## Critères d'acceptation

- [x] AC1 — Bail sans fin à 2 mois : contrat, ressource, fiche et dialogue disent qu'aucune indemnité ne s'applique ; pénalité 0, aucune facture.
- [x] AC2 — La même fiche avec une fin à un an : 800 000, et les mois sont de nouveau annoncés.
- [x] AC3 — Un contrat figé garde ses octets et son empreinte.

## Hors périmètre

- La durée du préavis et le calcul de l'indemnité.

## Notes d'implémentation

- La ressource ne rend pas 0 mois : la feuille des termes partirait de ce 0 et effacerait la valeur prévue au bail.
- Un bail sans contrat figé est rendu à la volée, comme avant : lui seul porte le texte neuf.
- Ablations : `penaltyApplies()` toujours vrai, 2 rouges ; drapeau ignoré par le front, 3 rouges.
