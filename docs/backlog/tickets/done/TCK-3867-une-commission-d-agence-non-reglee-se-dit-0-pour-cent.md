---
id: TCK-3867
title: "Une commission d'agence non réglée se dit « 0 % », sur la fiche du bailleur et dans le bail"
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
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-333--ce-que-lécran-ou-le-document-dit-dune-colonne-vide-face-à-ce-que-le-service-applique"
tags: [api, front, owners, leases, commission, pistes]
---

## Objectif utilisateur

Le personnel voit, avant d'encaisser, que l'agence ne prend aucune commission faute de taux.

## Contexte

Réf : **P333.04** du fichier de pistes. Sans taux, 0 % s'applique et se fige sur chaque loyer encaissé. La fiche montrait « — » et le bail omettait la ligne.

## Décision du porteur

> quand aucun taux de commission ne s'applique, la fiche du bailleur et le récapitulatif du bail écrivent « 0 %, taux de l'agence non réglé » à la place du tiret ou de la ligne absente, avec un lien vers le réglage pour la seule personne qui peut le modifier ; un taux réglé à 0 % s'écrit « 0 % », sans la mention ; aucun calcul ni taux figé ne change ; tests : agence sans taux, taux à 0 et taux à 8 sur les deux écrans, lien absent sans le droit ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/owners/{id}` et `GET /api/leases/defaults` rendent `can_edit_commission_rate` (booléen) ; dans les valeurs du bail, à côté de `agency_commission_rate` et au même public.

## Contraintes strictes (métier)

- Le droit rendu est celui de l'écriture (`AgencyPolicy::configure`), fermé sous une suspension.
- Ni le calcul ni le taux figé à l'encaissement ne changent (ADR-0039).

## Delta à produire

- [x] `AgencyPolicy::regleLaCommission()`.
- [x] `CommissionNonReglee`, lu par la fiche du bailleur et par le formulaire du bail.

## Critères d'acceptation

- [x] AC1 — Agence sans taux : « 0 %, taux de l'agence non réglé » sur les deux écrans.
- [x] AC2 — Taux à 0 et à 8 : « 0 % » et « 8 % », sans la mention.
- [x] AC3 — Sans le droit, pas de lien ; avec, il mène à la section « Facturation » de l'agence.

## Hors périmètre

- Les loyers déjà encaissés gardent leur taux figé.

## Notes d'implémentation

- Le récapitulatif du bail n'existe qu'au téléphone. Au bureau, le champ « Commission de gestion » tient sa place : il porte la même mention, sinon le bureau resterait muet.
- Le lien quitte un formulaire en cours : il passe par la même sauvegarde de brouillon que le lien des réglages du bail.
- Ablations : droit toujours vrai à l'API, 2 rouges ; texte et droit ignorés par le front, 4 rouges.
