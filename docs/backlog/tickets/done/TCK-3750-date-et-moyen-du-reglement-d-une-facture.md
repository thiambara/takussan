---
id: TCK-3750
title: "Une facture dit quand et comment elle a été réglée, et son PDF parle français"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#9-invoice"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-320--facture-ou-acompte-de-réservation-payé-en-ligne-sans-avis-ni-reçu"
tags: [api, front, factures, pdf, paiements, pistes]
---

## Objectif utilisateur

Le client et l'agence lisent sur la facture la date de son règlement, et le moyen s'il a été fait en ligne.

## Contexte

Réf : **P320.05** du fichier de pistes. `invoices` n'avait pas de date de paiement, et le PDF imprimait « paid ».

**Décision du porteur** : validé — colonne `invoices.paid_at` nulle, avec son `down()`, posée une seule fois par la passerelle et par `markPaid`, sans date inventée pour les factures déjà payées ; « Payée le … par Wave » sur la fiche et le PDF, le moyen seulement si `metadata.gateway.settled_by` désigne une transaction en ligne ; un libellé français pour chaque statut du PDF ; rapprochement inchangé ; tests : règlement en ligne, règlement manuel, essai en ligne abandonné puis règlement manuel → aucun moyen affiché ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `invoices.paid_at`, nulle, avec son `down()` ; aucune reprise des factures déjà payées.
- `InvoiceResource.paid_at` et `InvoiceResource.paid_online_by` (`wave`, `orange_money`, `card`, ou `null`).
- PDF : « Règlement : Payée le … par … » ; un libellé par statut (`lang/*/invoices.php`, clé `pdf`).

## Contraintes strictes (métier)

- La date se pose une seule fois, par la passerelle ou par `markPaid`.
- Le moyen vient du checkout que désigne `metadata.gateway.settled_by`, jamais de `payment_method`, qui se pose à l'ouverture du paiement.
- Le rapprochement garde `issue_date` pour les factures.

## Delta à produire

- [x] La colonne, ses deux écritures et la lecture du moyen.
- [x] La fiche et le PDF.

## Critères d'acceptation

- [x] AC1 — Réglée en ligne : date et moyen sur la fiche et le PDF ; un rejeu ne change pas la date.
- [x] AC2 — Réglée à la main : la date seule.
- [x] AC3 — Essai en ligne abandonné puis règlement à la main : aucun moyen affiché.
- [x] AC4 — Déjà payée avant la colonne : aucune date.
- [x] AC5 — Chaque statut a son libellé français dans le PDF.

## Hors périmètre

- La vue d'ensemble du rapprochement, qui écarte les factures faute de date de paiement : inchangée, par décision.
- `docs/models-spec.md` ne décrit pas encore la colonne : à reporter par `/sync-specs`.

## Notes d'implémentation

- Un avoir a le statut `void` : le PDF le dit « Émis », car « Annulée » dirait le contraire de ce qu'il est.
- La page de retour du paiement affiche la date d'une facture sans changement : elle lisait déjà `paid_at`.
- Ablations : voir la ligne `Mesure` de P320.05.
