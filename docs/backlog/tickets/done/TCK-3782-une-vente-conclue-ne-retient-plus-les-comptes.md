---
id: TCK-3782
title: "Une vente conclue ne retient plus ni les comptes, ni la fiche, ni le bien"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3770]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, effacement, donnees-personnelles, pistes]
---

## Objectif utilisateur

L'acheteur et le vendeur d'un bien passé « Vendu » peuvent effacer leur compte, sans annuler une vente bien réelle.

## Contexte

Réf : **P326.07** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). Une vente reste `active` à vie ; quatre lecteurs y voyaient un bail en cours.

## Décision du porteur

> après P326.01 : une vente `active` dont le bien est passé « Vendu » est conclue ; elle sort alors des obligations ouvertes de l'acheteur et du vendeur, des baux en cours du départ du bailleur, et des refus de supprimer la fiche client et le bien ; une seconde vente reste refusée ; une seule définition, lue par ces lecteurs ; tests : bien « Vendu » → comptes effaçables, seconde vente en 409 ; bien non « Vendu » → obligations gardées ; location sur un bien « Vendu » → inchangée ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `Lease::scopeSaufVentesConclues()` : la seule définition, une vente `active` dont le bien est « Vendu ».
- [x] `AccountDeletionService::collectOpenObligations()` (acheteur et vendeur, donc aussi le registre des demandes de droits), `OwnerDeparture`, `GestesDuBien::refusDeSupprimer()` et `CustomerController::destroy()` la lisent.

## Critères d'acceptation

- [x] Bien « Vendu » → aucune obligation, ni pour l'acheteur ni pour le vendeur ; fiche client et bien supprimables ; seconde vente en 409.
- [x] Bien non « Vendu », ou vente en cours d'annulation → tout est retenu.
- [x] Location sur un bien « Vendu » → inchangée.

## Hors périmètre

- Les garants : la suppression d'un garant d'une vente conclue reste refusée, la décision ne nomme que quatre lecteurs.
- Le bien « Vendu » qu'un bailleur garde dans l'agence compte toujours dans ses biens à son départ (ADR-0108 § 1).

## Notes d'implémentation

- Le bien est lu supprimé compris : sinon, supprimer le bien vendu refermait l'effacement des comptes.
- Un acompte encore dû retient toujours l'acheteur : c'est une échéance, pas un contrat en cours.
- La seconde vente reste refusée sans rien changer : `ventesActives()` ne lit pas le statut du bien.
- Ablations, une par une : le type, le statut, le bien supprimé, et chacun des cinq lecteurs → 1 rouge chacune.
