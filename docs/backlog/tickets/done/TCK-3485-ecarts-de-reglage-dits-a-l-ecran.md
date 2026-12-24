---
id: TCK-3485
title: "Un brouillon de facture et le relevé du bailleur disent l'écart avec le réglage de l'agence"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [front, factures, reversements, pistes]
---

## Objectif utilisateur

Qui émet un brouillon voit que son taux de TVA n'est plus celui de l'agence ; le bailleur ne lit plus deux dates de versement.

## Contexte

Réf : **P283.07** du fichier de pistes, `validé`. Critère accordé : V7 (avertissement et phrases neufs). Le brouillon garde son taux (ADR-0039 § 7) sans que rien ne le dise ; la règle de versement du relevé, lue au jour, pouvait contredire la date d'un reversement déjà programmé.

## Décision du porteur

> (1) à l'émission d'un brouillon dont le taux diffère de celui de l'agence, la fiche dit « TVA de cette facture : 0 %. Taux de votre agence : 18 %. », valeurs réelles, sans bloquer ni changer le taux ; (2) au relevé du bailleur, la règle de versement ne se montre plus quand un reversement programmé porte sa date ; (3) la phrase du réglage se livre avec P283.02 ; tests : taux égal → rien, différent → phrase ; reversement programmé → date seule

## Contrat de données

- Aucun changement d'API : `GET /api/agencies/{id}` (`default_tax_rate`), `owner-statements.next_payout.scheduled_at`.

## Delta à produire

- [x] `InvoiceDetailDialog` : `EcartDeTva`, monté pour qui peut émettre le brouillon.
- [x] `useAgencyInvoiceDefaults(agence?)` lit l'agence de la facture ; la fiche d'agence périme ce cache en s'enregistrant.
- [x] `RevenusDuBailleur` : la règle se retire quand le prochain reversement porte sa date.
- [x] La phrase du réglage (point 3) est livrée par TCK-3483.
- [x] Tests : `InvoiceDetailDialog.ecart-de-tva.test.tsx`, `LoyersDuBailleur.tck-2916.test.tsx`, `FicheDeLAgence.facturation.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Brouillon à 0 %, agence à 18 % : « TVA de cette facture : 0 %. Taux de votre agence : 18 %. », et « Envoyer » reste offert.
- [x] AC2 — Taux égal, ou absent des deux côtés : rien. Sans le droit d'émettre : rien, et aucune lecture de l'agence.
- [x] AC3 — Reversement programmé : sa date seule ; en préparation, sans date : la règle reste.

## Hors périmètre

- Modifier le taux d'un brouillon : aucune route ne le permet, il s'annule et se ressaisit.

## Notes d'implémentation

- Un taux absent se compte 0 %, sur la facture comme à l'agence.
- Le réglage lu se gardait cinq minutes : sans l'invalidation, un taux changé puis un brouillon ouvert dans la même séance n'auraient rien dit.
- `wo` porte le texte français (wolof en pause).
- Ablations, chacune remise : comparaison des taux retirée → 2 rouges ; condition d'émission retirée → 1 ; condition du reversement programmé retirée → 1 ; invalidation retirée → 1.
