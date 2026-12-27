---
id: TCK-3188
title: "Les écrans d'argent d'une agence ne lisent que les paiements de cette agence"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-258--finances-et-rapprochement"
tags: [api, front, finances, isolation, pistes]
---

## Objectif utilisateur

L'administrateur d'une agence, locataire ou bailleur dans une autre, ne voit pas ses paiements personnels parmi les encaissements et les impayés de la sienne.

## Contexte

Réf : **P258.01** du fichier de pistes, `validé` (V1).

## Décision du porteur

validé — les écrans d'argent d'une agence et leur export envoient l'agence affichée, et l'API vérifie que l'appelant y a le droit de lire les paiements (403 sinon) avant de n'y rendre que ceux de cette agence ; « Mes paiements » ne change pas ; garde : registre et tuile égaux pour un administrateur locataire ou bailleur ailleurs

## Contraintes strictes (métier)

- Le filtre s'ajoute au cloisonnement du lecteur ; il n'ouvre aucune ligne de plus.
- Le droit est celui qui ouvre déjà ces lignes : être du personnel de l'agence, sous un profil actif de cette agence.
- Une agence inconnue est refusée comme une agence interdite.

## Delta à produire

- [x] `filter[agency_id]` sur `GET /api/payments/history` et `GET /api/export/payment_history` (et son `count`), jugé par
  `AgencyPolicy::viewPayments`.
- [x] Le relais d'export du front transmet ce filtre.
- [x] « Argent » (point du mois, registre, impayés, dossier, file de relance), l'onglet Impayés de Rapports et sa pastille,
  et l'échéance la plus en retard de l'accueil l'envoient.

## Critères d'acceptation

- [x] AC1 — Admin de A, locataire et bailleur dans B : l'encaissé du registre égale la tuile, et le compte des impayés
  celui de la synthèse.
- [x] AC2 — Sans le filtre, la lecture garde ses lignes personnelles.
- [x] AC3 — L'export et son compte ne portent que l'agence demandée.
- [x] AC4 — 403 pour le bailleur de l'agence, un tiers, et l'admin sur une autre agence ; 422 sur un identifiant illisible.
- [x] AC5 — Chaque lecture de l'historique par les écrans d'« Argent » porte l'agence affichée.

## Hors périmètre

- « Mes paiements » et les écrans du bailleur et du locataire.
- Une réservation dont l'agence diffère de celle de son bien : le registre suit la réservation, la tuile suit le bien.

## Notes d'implémentation

- Avant correctif : 1 432 000 au registre contre 100 000 à la tuile (777 000 de locataire, 555 000 de bailleur dans B).
- Le filtre suit `bookings.agency_id` et `leases.agency_id`, comme le cloisonnement du personnel : la tuile lit
  `properties.agency_id` pour une réservation, ce qui ouvrirait ici des lignes d'une autre agence.
- La garde du relais d'export refusait `filter[agency_id]` comme exemple de clé inconnue : elle prend `tenant_id`.
- Ablations : droit retiré → 1 rouge sur 5 ; filtre non envoyé par le front → 8 rouges sur 8.
