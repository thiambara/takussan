---
id: TCK-3953
title: "Le propriétaire ne demande plus la visite de son propre bien"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3951]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, front, visites, pistes]
---

## Objectif utilisateur

L'agence ne reçoit plus une demande de visite sans objet, et le propriétaire lit que le bien est le sien.

## Contexte

Réf : **P341.04** du fichier de pistes. Mesuré par le mesureur : bailleur connecté, son bien publié, 201 par les deux portes, l'avis partait à lui-même et à l'administrateur. La réservation refusait déjà ce cas.

## Décision du porteur (déléguée)

la demande de visite du propriétaire du bien est refusée dans `GestesDeLaVisite::demander()`, avant toute écriture et tout avis, par le code neuf `visit.own_property` (403), sur les deux portes ; le propriétaire est celui de `BailleurDuBien::est()`, hôte individuel compris, jamais l'agent qui a seulement saisi le bien ; la planification par le personnel pour un client (`planifier()`) ne change pas, hôte individuel compris ; sur la fiche publique, « Demander une visite » cède la place au « C'est votre bien » de P339.03, donc après elle ou avec elle ; tests : bailleur connecté → 403 sur `POST /api/property-visits` et `POST /api/public/properties/{slug}/visit-request`, aucune visite, aucun avis ; agent qui a saisi le bien, autre compte et visiteur sans compte → 201 ; hôte individuel qui planifie pour un client → 201 ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes

- Le propriétaire est celui de `BailleurDuBien::est()`, jamais l'agent qui a seulement saisi le bien.
- `planifier()` ne change pas, hôte individuel compris.

## Delta à produire

- [x] `GestesDeLaVisite::demander()` refuse par `visit.own_property` (403), avant toute écriture.
- [x] Le code en `fr`, `en` et `wo` (texte français).
- [x] La fiche : pas de « Demander une visite » au propriétaire (posé avec TCK-3951), et la boîte n'est plus montée pour lui.

## Critères d'acceptation

- [x] AC1 — bailleur connecté : 403 sur `POST /api/property-visits` et `POST /api/public/properties/{slug}/visit-request`, aucune visite, aucune fiche client, aucun avis ; bien d'agence comme bien sans agence.
- [x] AC2 — agent qui a saisi le bien, autre compte, visiteur sans compte → 201.
- [x] AC3 — hôte individuel qui planifie pour un client → 201.

## Notes d'implémentation

- Deux cas de `PropertyVisitVerificationAdverseTest` décrivaient l'ancienne règle (le bailleur demandait pour lui-même) : ils attendent maintenant le refus, et qu'aucune visite ne soit écrite.
- Ablation : le refus retiré, `test_the_owner_cannot_request_a_visit_of_his_own_property` rougit.
