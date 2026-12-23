---
id: TCK-3269
title: "L'approbation d'un reversement attend que ses destinations soient lues"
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
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, reversements, erreurs, pistes]
---

## Objectif utilisateur

Ne pas approuver un reversement sans destination parce qu'une lecture a échoué.

## Contexte

Réf : **P269.03** du fichier de pistes. `GET /api/payout-methods` en 500 : l'écran écrivait « Aucune destination n'est prévue », et « Approuver » partait sans `payout_method_id`.

## Décision du porteur

validé — tant que les destinations de versement ne sont pas lues (chargement ou échec), « Approuver » est fermé ; sur un échec, l'écran le dit et offre « Réessayer », sans écrire « Aucune destination n'est prévue » ; de même au paiement, pour « aucune destination vérifiée » ; une liste lue et vide garde le texte et l'approbation d'aujourd'hui (espèces, chèque) ; tests : lecture en 500 ou en cours → aucun `POST`, lecture vide → approbation permise

## Delta à produire

- [x] « Approuver » fermé tant que les destinations ne sont pas lues.
- [x] Échec dit avec « Réessayer », à l'approbation et au paiement.

## Critères d'acceptation

- [x] AC1 — Lecture en 500 ou en cours : aucun `POST` d'approbation, aucun « Aucune destination ».
- [x] AC2 — Lecture vide : texte et approbation d'aujourd'hui.
- [x] AC3 — Caution rendue au locataire : aucune destination à lire, l'approbation reste ouverte.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- Ablation : 3 rouges (échec, en cours, paiement) ; la liste vide et la caution du locataire restent vertes, ce sont des témoins.
