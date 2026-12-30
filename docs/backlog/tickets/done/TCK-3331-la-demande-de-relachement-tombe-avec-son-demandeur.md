---
id: TCK-3331
title: "La demande de relâchement du seuil tombe quand son demandeur n'est plus approbateur"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [api, payouts, securite, pistes]
---

## Objectif utilisateur

Relâcher le contrôle des sorties d'argent demande deux personnes qui en décident encore, au moment où il se relâche.

## Contexte

Réf : **P275.05** du fichier de pistes. La confirmation jugeait l'échéance, la personne et la valeur, jamais les droits du demandeur : le dernier approbateur supprimait seul le seuil en confirmant la demande d'un collègue suspendu ou retiré. Critère accordé : V2.

## Décision du porteur

> la confirmation d'un relâchement du seuil exige que le demandeur soit encore parmi `PayoutApprovers::holders()`, au sens de P273.02 ; sinon la demande est effacée et la réponse est celle d'une demande expirée, seuil inchangé ; tests : demandeur actif → 200, suspendu, retiré ou privé de la capacité → refus ; spec : ADR-0039 § 4, amendée par la session

## Delta à produire

- [x] `PayoutApprovalThreshold::confirm()` : demandeur absent de `PayoutApprovers::holders()` → même traitement qu'une demande expirée (effacée, tracée, 422).
- [x] Test : `PayoutApprovalThresholdTest::test_a_relaxation_falls_with_its_requester`, quatre cas.

## Critères d'acceptation

- [x] AC1 — Demandeur toujours approbateur → 200, seuil relâché.
- [x] AC2 — Demandeur suspendu, retiré, ou privé de `payouts.approve` → 422 `payout.threshold_request_expired`, seuil inchangé, demande effacée, une trace `agency_payout_threshold_relax_expired`.

## Hors périmètre

- L'écran de réglage montre encore la demande tant que personne ne tente de la confirmer : la fiche de l'agence ne juge que l'échéance.

## Reste à faire

- « Au sens de P273.02 » : tant que P273.02 n'est pas livrée, `holders()` compte encore qui tient `payouts.approve` sans `payouts.create` ; la règle d'ici la lit et se resserrera avec elle, sans autre changement.

## Notes d'implémentation

- Rouge avant correctif : 3 cas sur 4 rendaient 200, le témoin passait ; c'est aussi l'ablation.
- Le jugement est dans la branche d'expiration, donc avant la séparation des tâches et la valeur lue : un refus levé dans la transaction annulerait l'effacement.
