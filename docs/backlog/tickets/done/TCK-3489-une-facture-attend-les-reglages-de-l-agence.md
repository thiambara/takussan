---
id: TCK-3489
title: "Une facture ne part qu'avec le taux et la devise lus sur l'agence"
status: done
phase: P1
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
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, factures, tva, resilience, pistes]
---

## Objectif utilisateur

Le personnel d'une agence qui crée une facture pendant une panne n'émet pas une facture à 0 % de TVA en XOF à la place
du taux et de la devise de son agence.

## Contexte

Réf : **P285.02**. `useAgencyInvoiceDefaults` ne rendait que `ready` : une lecture en échec ressemblait à une lecture en
cours, et le dialogue envoyait `tax_rate: 0` et `XOF`. L'API garde un taux envoyé, `0` compris.

**Décision du porteur** : « le dialogue ferme l'envoi tant que les réglages de l'agence ne sont pas lus, réponse en cours comprise, et dit l'échec avec « Réessayer » ; jamais 0 ni XOF par défaut ; tests : agence en 500 → alerte et aucun `POST`, réponse retardée → envoi fermé, puis taux et devise de l'agence »

## Contrat de données

Aucun changement d'API : `GET /api/agencies/{id}`, `POST /api/invoices`.

## Direction UX / Artistique

L'échec se dit au-dessus des boutons du dialogue, avec les textes communs : aucun texte neuf.

## Contraintes strictes (métier)

- Aucun envoi tant que l'agence n'est pas lue, réponse en cours comprise.
- La saisie déjà faite reste.
- Un compte sans agence n'a rien à lire : son envoi reste ouvert, comme avant.

## Delta à produire

- [x] `useAgencyInvoiceDefaults` rend `aLire` et `lecture`.
- [x] `CreateInvoiceDialog` ferme l'envoi et dit l'échec avec « Réessayer ».
- [x] La garde de TCK-3389 couvre ce crochet : c'est le reste de P285.06.

## Critères d'acceptation

- [x] AC1 — Agence en 500 : une alerte, aucun `POST`, au clic comme à la touche Entrée.
- [x] AC2 — « Réessayer » : la saisie est là, et l'envoi porte 18 % et EUR.
- [x] AC3 — Réponse retardée : envoi fermé sans alerte, puis taux et devise de l'agence.
- [x] AC4 — Compte sans agence : envoi ouvert, aucune alerte.

## Hors périmètre

- Une agence dont la devise n'est pas une devise de facture connue du front garde le repli XOF de P133.03.

## Notes d'implémentation

- Une lecture refusée (404) dit l'absence, sans « Réessayer » (TCK-2814), et l'envoi reste fermé.
- Ablation : `aLire` retiré du bouton, 3 rouges, dont la garde ; `EchecDeLecture` retiré, 1 rouge.
