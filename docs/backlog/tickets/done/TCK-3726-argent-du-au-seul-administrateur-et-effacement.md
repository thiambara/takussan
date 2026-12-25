---
id: TCK-3726
title: "L'hôte seul dans son espace peut effacer son compte même quand son agence a encaissé pour lui"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-2015]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, account, payout, agency, pistes]
---

## Objectif utilisateur

L'hôte qui tient seul son espace efface son compte, même après avoir encaissé une somme.

## Contexte

Réf : **P318.01** du fichier de pistes. `payout_due` comptait la somme que l'agence doit à son seul administrateur, alors que la séparation des tâches (ADR-0039 § 4) lui interdit d'en préparer le reversement : l'obligation ne pouvait pas se lever. La règle est au point 3 de l'amendement du 2026-12-25 de l'ADR-0048.

## Décision du porteur

> `payout_due` ne retient pas l'effacement quand le compte est administrateur de l'agence qui doit et que celle-ci n'a aucun autre personnel actif ; un bailleur sans rôle d'administrateur reste retenu ; tests : hôte seul ayant encaissé → effacement accepté ; bailleur créancier → retenu ; spec : ADR-0048, amendée par la session

## Contrat de données

Aucun changement de forme : la liste d'obligations de `AccountDeletionService::collectOpenObligations()` ne porte plus cette ligne.

## Contraintes strictes (métier)

- Le compte doit être administrateur ACTIF de l'agence qui doit, et son seul personnel actif.
- Un bailleur sans rôle d'administrateur reste retenu, même dans une agence restée sans personne.

## Delta à produire

- [x] `App\Services\Agency\PresenceDansLAgence::reste()`, la règle « personnel actif » sortie d'`ErasedAgencyAdmin`.
- [x] `AccountDeletionService::agenciesOwingPayout()` écarte l'agence que le compte tient seul.
- [x] Tests : `EffacementEtArgentDeLAgenceTest`.

## Critères d'acceptation

- [x] AC1 — Espace individuel avec puis sans profil de bailleur, et agence standard, loyer ou séjour encaissé : aucune obligation, demande acceptée.
- [x] AC2 — Bailleur sans rôle d'administrateur : `payout_due`.
- [x] AC3 — Administrateur avec un autre membre actif : `payout_due`.

## Hors périmètre

- Un reversement déjà en cours au nom du compte (`payout`) le retient toujours.
- Ce que l'agence doit à un tiers : P318.02, TCK-3728.

## Notes d'implémentation

- Ablations : écart retiré → les six cas d'AC1 rouges ; condition « aucun autre personnel » retirée → AC3 rouge.
