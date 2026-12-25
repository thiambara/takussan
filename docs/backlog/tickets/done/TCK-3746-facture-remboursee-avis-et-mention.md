---
id: TCK-3746
title: "Une facture remboursée par le fournisseur prévient l'agence et le dit sur sa fiche"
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
tags: [api, front, paiements, remboursements, factures, pistes]
---

## Objectif utilisateur

L'agence apprend qu'une facture a été remboursée, et lit combien et quand.

## Contexte

Réf : **P320.04** du fichier de pistes. Une facture remboursée par le fournisseur restait `paid` sans avis ni mention, et aucun geste ne permettait l'avoir.

**Décision du porteur** : validé — d'abord : un remboursement constaté par le fournisseur prévient l'émetteur et les administrateurs actifs, et se lit sur la fiche de la facture (somme et date), statut inchangé ; ensuite, dans un second ticket : l'avoir, proposé par un geste et jamais automatique ; tests : facture réglée puis remboursée → un avis et une mention, toujours `paid` ; textes en `fr` et `en`, texte français en `wo`

Ce ticket porte la première partie ; l'avoir est TCK-3748.

## Contrat de données

- `InvoiceResource.refund` : `{amount, at}` ou `null`, lu de `metadata.gateway.refund` (`InvoiceRefundNote`).
- Avis `invoice.refunded` {amount, reference, customer}, cible `invoice`, à l'émetteur et aux administrateurs actifs.

## Contraintes strictes (métier)

- Le statut reste `paid`. Un rejeu ne prévient pas deux fois.
- L'encaissement en double rendu (TCK-3742) n'est pas un remboursement de la facture.

## Delta à produire

- [x] La somme et la date notées, l'événement et l'avis.
- [x] La mention sur la fiche.

## Critères d'acceptation

- [x] AC1 — Facture réglée puis remboursée : un avis par destinataire, la mention, toujours `paid`.
- [x] AC2 — Remboursement reçu avant le règlement, ou sans montant : appliqué avec lui, au total de la facture.
- [x] AC3 — Un administrateur suspendu n'est pas prévenu.

## Hors périmètre

- Prévenir le client : la décision ne nomme que l'agence ; il lit la mention sur sa fiche.

## Notes d'implémentation

- Une facture n'a pas de colonne `amount` : la somme annoncée était plafonnée à 0 avant ce ticket.
- Ablations : voir la ligne `Mesure` de P320.04.
