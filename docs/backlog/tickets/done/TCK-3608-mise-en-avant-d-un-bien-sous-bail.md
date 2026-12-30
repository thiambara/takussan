---
id: TCK-3608
title: "L'achat d'une mise en avant prévient quand le bien est sous bail, et propose de le passer en « Loué »"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-633, TCK-2664, TCK-3536]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  adr:
    - "docs/adr/0061-credits-d-espace-et-boost-des-annonces.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, boost, credits, lease, pistes]
---

## Objectif utilisateur

Une agence ne paie pas par mégarde la mise en avant d'un logement déjà loué.

## Contexte

Réf : **P300.04** du fichier de pistes. L'achat se fait depuis la fiche du bien (`BoostDialog`) et depuis la page Crédits (`MettreEnAvant`) ; aucun des deux ne parlait du bail. L'ADR-0061 § 8 est amendé du 2026-12-25. Critère accordé : V1.

## Décision du porteur

> à l'achat d'une mise en avant d'un bien sous bail en cours, l'écran prévient et propose de passer le bien en « Loué » ; l'achat reste possible, l'annonce pouvant servir à relouer ; rien n'est remboursé à la seule signature du bail : seul le statut « Loué » rend les jours, comme aujourd'hui ; tests : bail en cours → avertissement et achat possible, statut `rented` → jours rendus ; texte français en `wo` ; spec : ADR-0061 § 8, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- « Sous bail en cours » est la règle de TCK-3536 (`LoueEncoreEnLigne`) : un bien à louer et en ligne, sous un bail en vigueur, commencé ou signé pour plus tard. Une vente ne compte pas.
- Le geste « Loué » suit le droit de modifier le bien. Sans lui, l'avertissement reste, sans bouton.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] `GET /api/properties/{id}/boosts` rend `ongoing_lease` : `null`, ou `{ends_on, can_mark_rented}`.
- [x] `BienSousBail`, dans les deux parcours d'achat, avec `PasserLeBienDialog`.

## Critères d'acceptation

- [x] Bail en cours → avertissement avec la date de fin, et achat accepté (201).
- [x] Préavis → le jour du départ ; bail sans fin → aucune date ; brouillon, vente ou bail échu → rien.
- [x] Activer le bail ne rend rien ; passer le bien « Loué » rend les jours pleins.
- [x] « Plus tard » ramène à l'achat ; « Loué » confirmé ferme le parcours.

## Hors périmètre

- Le remboursement lui-même : inchangé.

## Notes d'implémentation

- La règle du remboursement était déjà juste : son test est vert dès le départ et sert de garde.
- Ablation : `ongoing_lease` forcé à `null` → 2 rouges ; `BienSousBail` retiré de `BoostDialog` → 3 rouges, de `MettreEnAvant` → 2 rouges ; remis, verts.
