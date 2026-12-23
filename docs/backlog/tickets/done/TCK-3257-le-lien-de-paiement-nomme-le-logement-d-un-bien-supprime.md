---
id: TCK-3257
title: "Le lien de paiement nomme le logement même quand le bien est supprimé"
status: done
phase: P1
family: back
estimate: XS
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#84-leasepaymentlink-"
  adr:
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
tags: [back, paiements, biens, pistes]
---

## Objectif utilisateur

Un locataire de deux logements sait lequel il paie, même si l'agence a supprimé le bien.

## Contexte

Réf : **P271.05** du fichier de pistes. `LeasePaymentLinkService::resolve()` chargeait le bien sans la corbeille : la page
réclamait 150 000 XOF, `property.title` et `neighborhood` nuls. La quittance du même lien lit déjà la corbeille.

## Delta à produire

- [x] `LeasePaymentLinkService::resolve()` charge `lease.property` corbeille comprise, avec son adresse.
- [x] Test dans `PublicPaymentLinkTest`.

## Critères d'acceptation

- [x] AC1 — Bien supprimé : la réponse de `GET /api/pay/{jeton}` est identique à celle d'avant la suppression (titre,
  quartier, montant, fournisseurs, échéance du lien).

## Hors périmètre

- Refuser la suppression d'un bien sous bail : TCK-3255.

## Notes d'implémentation

- Le test, rouge avant le correctif, compare la réponse entière : le correctif d'une ligne n'a pas d'autre ablation.
