---
id: TCK-3955
title: "Les tests jouent un particulier par son agence individuelle, plus par un bien sans agence"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, tests, agences, pistes]
---

## Objectif utilisateur

Aucun écran ne change. Un défaut qui touche l'hôte réel, bailleur et administrateur de son agence individuelle, se voit désormais dans les tests qui parlent d'un particulier.

## Contexte

Réf : **P341.05** du fichier de pistes. Depuis l'espace individuel (TCK-255, TCK-633), un particulier publie dans son agence `individual`. Les tests le jouaient par un bien sans agence, qu'aucun écran ne crée plus.

## Décision du porteur (déléguée)

une fabrique « hôte individuel » (compte à la fois bailleur et administrateur de son agence `individual`, bien dans cette agence) sert les tests qui parlent d'un particulier ; les tests qui posent un bien sans agence pour jouer un particulier y passent, par lots, sans affaiblir une assertion ; ceux qui éprouvent la règle écrite du bien sans agence (ADR-0031, 0049, 0059, 0118) restent ; aucun code de `app/` ne change ; reste : rendre `properties.agency_id` obligatoire et retirer les branches, par un ADR, après le compte des biens sans agence en préproduction, lignes supprimées comprises, qui attend le porteur

## Reste à faire

rendre `properties.agency_id` obligatoire et retirer les branches, par un ADR, après le compte des biens sans agence en préproduction, lignes supprimées comprises, qui attend le porteur

## Contraintes strictes

- Aucun code de `app/` ne change.
- Aucune assertion retirée ni affaiblie.
- Les tests qui éprouvent la règle écrite du bien sans agence (ADR-0031, 0049, 0059, 0118) restent.

## Delta à produire

- [x] `User::factory()->hoteIndividuel()` : agence `individual` dont il est l'administrateur principal, profil bailleur et profil administrateur actifs.
- [x] `Property::factory()->deLHote($hote)` : le bien, dans cette agence.
- [x] Premier lot : 11 fichiers de tests passent à cette fabrique.

## Critères d'acceptation

- [x] AC1 — l'hôte de la fabrique a la même agence et les mêmes profils que celui de `HostIndividualOnboardingService::autoOnboard()`.
- [x] AC2 — les 11 fichiers migrés sont verts, sans assertion retirée.

## Notes d'implémentation

- Fichiers du lot : `PublishReadinessTest`, `ConsentProofTest`, `PropertyContactsTest`, `PublicContactEndpointTest`, `MediaDeleteTest`, `CloturesDesObjetsTest`, `BailDuMemeBienTest`, `AncienNumeroSurPlaceTest`, `NumeroPublieVerifieTest`, `VisitesDuProprietaireInjoignableTest`, `BookingRefundTaskTest`.
- Laissés, parce qu'ils éprouvent la règle du bien sans agence, entre autres : `PropertyBulkAssignTest`, `PropertyReassignmentKeepsOwnerTest`, `ProprietaireDuBienTest`, `PropertyVisitAbilitiesTest`, `OwnerConfirmsAgencyVisitTest`, `MembreRetireBiensSaisisTest`.
- **Lots suivants** : `PropertyFactory` pose `agency_id` nul par défaut. Un test qui ne nomme que `user_id` joue donc encore ce cas sans le dire : 360 créations, dans 138 fichiers, comptées par script le 2026-12-26 sur la forme `Property::factory()->create([...])`.
- Pas d'ablation : aucun code de production ne change. C'est AC1 qui tient la fabrique à son modèle.
