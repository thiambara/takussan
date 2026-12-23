---
id: TCK-3247
title: "Un reversement accepte les pièces d'un bien supprimé que sa préparation propose"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [reversements, argent, corbeille, back, pistes]
---

## Objectif utilisateur

L'agence verse au bailleur tout ce que la préparation annonce, même quand le bien a été supprimé depuis.

## Contexte

Réf : **P267.01** du fichier de pistes. La préparation lit le bien corbeille comprise, la création le relisait sans : l'acompte et la facture d'intervention étaient refusés comme étrangers.

**Décision du porteur** : « la création d'un reversement accepte tout ce que sa préparation propose, bien supprimé compris : `assertItemsInScope()` lit le bien corbeille comprise ; une pièce d'un autre bailleur ou d'une autre agence reste refusée ; tests : bien supprimé, acompte seul, facture avec loyer, tout ensemble → 201 aux montants de la préparation ; autre bailleur → 422 »

## Contrat de données

- `POST /api/payouts` : 201 pour toute pièce que rend `GET /api/payouts/preparation`.

## Contraintes strictes (métier)

- Une pièce d'un autre bailleur ou d'une autre agence reste refusée (422), bien supprimé compris.
- Les montants créés sont ceux de la préparation.

## Delta à produire

- [x] `PayoutService::assertItemsInScope()` lit le bien corbeille comprise, pour l'acompte et pour la facture.

## Critères d'acceptation

- [x] AC1 — Bien supprimé : acompte seul, loyer et facture, tout ensemble → 201, aux montants de la préparation ; bien en place inchangé.
- [x] AC2 — Autre bailleur, autre agence → 422, aucun reversement écrit.

## Notes d'implémentation

- Deux lectures corrigées dans `assertItemsInScope()` : le bien de la réservation et celui de la facture. Le loyer se juge sur `leases.landlord_id`, il passait déjà.
- Ablation, chaque lecture à son tour : sans la corbeille pour l'acompte, 2 rouges sur 7 ; pour la facture, 2 rouges sur 7.
