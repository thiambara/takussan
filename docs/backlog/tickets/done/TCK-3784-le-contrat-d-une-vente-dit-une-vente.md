---
id: TCK-3784
title: "Le contrat d'une vente s'imprime comme un contrat de vente"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3772]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, pdf, contrat, pistes]
---

## Objectif utilisateur

Le document figé et signé par les deux parties d'une vente dit une vente, sans clause de location.

## Contexte

Réf : **P326.08** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). `contract.blade.php` n'avait qu'un gabarit, celui d'un bail ; le titre et l'étiquette étaient écrits en dur à trois endroits.

## Décision du porteur

> après P326.02 : le contrat d'une vente s'intitule « Contrat de vente », entre « Vendeur » et « Acheteur », sur le « Bien vendu », avec « Prix de vente », « Acompte » et « Date de la vente », signé « Le vendeur » et « L'acheteur » ; il n'imprime ni loyer, ni charges, ni fréquence, ni jour de paiement, ni pénalité, ni préavis, ni indemnité, ni révision, ni renouvellement, ni date de fin ; un contrat déjà figé ne change pas ; tests : rendu d'une vente sans aucune de ces lignes, celui d'une location inchangé ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `contract.blade.php` : « Contrat de vente », « Vendeur », « Acheteur », « Bien vendu », « Prix de vente », « Acompte », « Date de la vente », « Le vendeur », « L'acheteur » ; ni loyer, ni charges, ni fréquence, ni jour de paiement, ni pénalité, ni fin, ni renouvellement, ni préavis, ni indemnité, ni révision.
- [x] `Lease::nomDuContrat()` : titre et étiquette du document, lus par le contrat figé, le rendu à la volée et l'aperçu.

## Critères d'acceptation

- [x] Vente → aucune des lignes de location, même quand les colonnes sont remplies.
- [x] Location → même document qu'avant.
- [x] Titre et étiquette justes sur les trois rendus.

## Hors périmètre

- Les contrats déjà figés : leurs octets ne bougent pas.
- Le nom du fichier téléchargé (`bail-….pdf`) et la catégorie « Contrat de bail » du coffre de documents.

## Notes d'implémentation

- Location comparée à l'ancien gabarit par un test temporaire, retiré : octets identiques, avec et sans charges, pénalité et renouvellement. Les directives neuves sont en colonne 0 pour cela.
- L'acompte ne s'imprime que s'il y en a un ; garants, conditions générales et particulières restent, la décision ne les retire pas.
- Un contrat de vente déjà signé sans fichier figé se rend à la volée : lui prend les nouveaux mots.
- La garde « un terme imprimé, une ligne » se joue sur une location, qui imprime tout ; `test_a_sale_is_given_neither…` perd l'assertion du jour de paiement imprimé, absorbée.
- Ablations, une par une : la vente au gabarit, l'acompte nul, le nom du contrat, le titre figé, l'étiquette → 1 ou 2 rouges chacune.
