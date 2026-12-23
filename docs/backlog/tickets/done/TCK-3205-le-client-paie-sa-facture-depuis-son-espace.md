---
id: TCK-3205
title: "Le client facturé voit et paie ses factures ; lui seul ouvre ce paiement"
status: done
phase: P1
family: evolution
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3203]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#25-invoice-"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, web, factures, paiement, espace-client, autorisation, pistes]
---

## Objectif utilisateur

Le client trouve ses factures dans son espace, les lit et les paie en ligne, sans passer par l'agence.

## Contexte

Réf : **P257.07** du fichier de pistes.

`abilities.pay` d'une facture reprenait `InvoicePolicy::update`, qui n'admet pas le client : le personnel pouvait ouvrir le
paiement, le client recevait 403.

## Décision du porteur

> seul le client facturé ouvre le paiement en ligne de sa facture, par une aptitude `pay` distincte de `update` ; l'API refuse ce geste au personnel, qui garde l'enregistrement des paiements reçus ; l'espace du client montre ses factures (liste, fiche en lecture, « Payer en ligne »), livré dans le même ticket ou avant : le geste ne se retire pas au personnel tant que le client ne l'a pas ; test : client, autre client, agent, administrateur

## Contraintes strictes (métier)

- L'aptitude servie égale le verdict de `POST /api/invoices/{id}/initiate`, statut par statut.
- La page de retour du fournisseur vérifie le paiement au nom du client.

## Delta à produire

- [x] `InvoicePolicy::pay` : le client facturé seul ; `GestesDeLaFacture` la lit.
- [x] `verify` s'ouvre aussi au payeur (`pay`), en plus de `update`.
- [x] « Mes factures » sur la page « Paiements » du client : liste des factures émises, fiche en lecture, « Payer en ligne ».
- [x] `QuiOuvreLePaiementEnLigneTest`, `FacturesDuClient.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Client : aptitude vraie et 200 sur une facture émise ou échue. Autre client, agent, administrateur, bailleur : 403.
- [x] AC2 — Le client vérifie le paiement qu'il a ouvert.
- [x] AC3 — L'administrateur marque toujours la facture payée.
- [x] AC4 — L'espace client ne montre ni brouillon, ni avoir, ni geste de gestion.

## Hors périmètre

- `GET /api/invoices` et la fiche rendent déjà les brouillons au client facturé ; l'écran ne les demande pas, l'API ne change pas.
- `docs/features.md` § « Espace locataire » dit encore que l'espace ne montre pas les factures : à reporter par `/sync-specs`.

## Notes d'implémentation

- La section n'existe pas pour qui n'a aucune facture : la plupart des locataires n'en reçoivent pas.
- Un avoir se lit sur la facture qu'il annule (`credit_notes`), pas comme une ligne de plus.
- Le test de parité de TCK-3018 (`InvoiceGestesTest`) est absorbé par `QuiOuvreLePaiementEnLigneTest`, qui rougit quand le geste
  et la route divergent.
- Ablations : policy ramenée à `update`, 2 rouges ; geste ramené à `update`, 1 ; `verify` sans `pay`, 1.
- Les textes wolofs reprennent le français.
