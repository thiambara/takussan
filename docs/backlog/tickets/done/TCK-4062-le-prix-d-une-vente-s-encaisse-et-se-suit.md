---
id: TCK-4062
title: "Le prix d'une vente s'encaisse et se suit"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md"
  adr:
    - "docs/adr/0174-l-argent-d-une-vente-se-suit-par-parts-recues.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-362--argent-dune-vente"
tags: [api, front, ventes, paiements, pistes]
---

## Objectif utilisateur

L'agence enregistre ce que l'acheteur verse, voit ce qui reste à payer, et rend tout si la vente s'annule.

## Contexte

Réf : **P362.01**, **P362.02**, **P362.03**, **P362.04**, **P362.05** du fichier de pistes. Seul l'acompte s'encaissait, sous le nom de « caution », et il restait compté comme détenu après la vente.

## Décision du porteur (déléguée)

> L'ADR-0174 est écrit « Proposé » : au porteur de le confirmer.
>
> Une part du prix se saisit reçue ; aucune ligne en attente ne naît.
>
> Une vente est conclue quand le bien passe « Vendu » (ADR-0151) ; jusque-là, l'argent est détenu pour l'acheteur.

## Contraintes strictes (métier)

- ADR-0174 : une part se saisit reçue, sans échéancier, relance ni paiement en ligne.
- Le total versé et attendu ne dépasse jamais le prix, sous le verrou du contrat.
- L'argent d'une vente n'est jamais un loyer.

## Delta à produire

- [x] `LeasePaymentType::SalePrice`, `PrixDeVente`, `POST /api/leases/{lease}/sale-payments`, capacité `record_sale_payment`, `sale_settlement` au détail.
- [x] `scopeHeldDepositMovements` : une vente conclue sort des sommes détenues (tableau de bord, balance âgée, export).
- [x] Restitution d'une vente annulée : tout ce qui a été versé.
- [x] Annuler une saisie de part du prix la passe `cancelled`.
- [x] Avis `lease_payment.sale_received_landlord`, reçu et coffre au vocabulaire de la vente.
- [x] Fiche : « Versé · Reste », « Encaisser une part du prix » ; plus de « Encaisser » sans échéance.

## Critères d'acceptation

- [x] AC1 — Part saisie → reçue, reste recalculé ; au-delà du reste → 422 `lease_payment.exceeds_sale_price`.
- [x] AC2 — Location, vente non signée, lecteur sans droit → refus.
- [x] AC3 — Bien « Vendu » → l'argent quitte les cautions détenues.
- [x] AC4 — Vente annulée → tout le versé est à rendre.
- [x] AC5 — Avis et reçu sans « caution », « loyer » ni « locataire ».

## Hors périmètre

- Échéancier du prix et paiement en ligne.
- Commission d'une vente (P304.04).
