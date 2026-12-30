---
id: TCK-4098
title: "Factures payées en ligne à la plateforme versées à l'agence, et commission plafonnée par paiement"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#25-invoice-"
    - "docs/models-spec.md#45-platformpayout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
tags: [api, front, paiements, reversements, commission, migration]
---

## Objectif utilisateur

L'agence reçoit l'argent d'une facture que son client a payée en ligne à la plateforme, et la plateforme règle sa commission : un taux, 0 % compris, et un plafond.

## Contexte

Suite de P355.01. La clôture de la plateforme ne prenait que les loyers et les réservations : une facture payée en ligne à la plateforme n'était jamais versée. La commission n'avait pas de plafond.

## Décision du porteur

> « Même commission que les loyers en ligne » (2026-12-27).
>
> La commission est configurable, ce qui permet de la mettre à 0 %, et elle est plafonnée (2026-12-27).

## Décision du porteur (déléguée)

> Le plafond est une somme en FCFA par paiement, réglée au plan ou par dérogation ; vide, sans plafond. Il vaut pour tous les paiements en ligne, loyers et réservations compris.
>
> Une facture payée avant la mise en service est versée sans commission : pas de commission rétroactive (TCK-223).

## Critères d'acceptation

- [x] Facture de 100 000 F payée à la plateforme, taux de 5 % : 95 000 F versés à l'agence. Payée à l'agence ou en espèces : hors de la clôture.
- [x] Taux de 0 % : rien n'est retenu. Plafond de 3 000 F sur 10 000 F de commission : 3 000 F retenus.
- [x] La clôture, le détail, la préparation du bailleur et le rapport disent la même commission ; le loyer et sa pénalité partagent un plafond.
- [x] Le plafond se fige au paiement ; la dérogation passe avant le plan ; 0 est refusé.
- [x] Remboursée avant le versement, la facture le bloque ; après, l'agence est avertie.
- [x] L'indemnité de départ payée à la plateforme n'est due au bailleur qu'une fois versée à l'agence.
- [x] Une facture encaissée par la plateforme ne se propose plus au rapprochement bancaire de l'agence.

## Hors périmètre

- Compter les factures dans l'« Encaissé » et les frais du rapport de la plateforme (ADR-0057).
