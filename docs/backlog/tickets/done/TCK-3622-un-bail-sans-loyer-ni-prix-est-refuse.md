---
id: TCK-3622
title: "L'API refuse un bail sans loyer et une vente sans prix"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3620]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [api, lease, pistes]
---

## Objectif utilisateur

Un locataire ne reçoit plus un contrat au loyer vide, suivi d'un échéancier qui lui réclame 0 F chaque mois.

## Contexte

Réf : **P304.07** du fichier de pistes. `POST /api/leases` sans loyer répondait 201 ; le contrat s'imprimait sans montant et l'activation générait 12 loyers à 0,00. Seul le formulaire l'exigeait.

## Décision du porteur

> à la création, un loyer strictement positif est exigé pour une location et un prix strictement positif pour une vente, après la reprise de la candidature ; les baux existants ne changent pas ; tests : les deux refus en 422, candidature sans montant → refus qui nomme le champ, candidature avec montant → 201

## Hypothèses (mode sans humain)

- « Après la reprise » comprend celle de P304.02 : une demande qui tait le loyer d'un bien loué au mois naît au loyer annoncé. Le refus vise donc un montant envoyé vide ou nul, et ce que rien ne peut fournir (bien à l'année, candidature sans montant).
- L'aperçu du contrat, qui partage la préparation, refuse de même : le formulaire ne le demande déjà qu'avec un montant.

## Delta à produire

- [x] `LeaseService::assertUnPrixPositif()`, après toute reprise et après les refus d'autorisation.
- [x] Messages `lease.rent_required` et `lease.sale_price_required` (`fr`, `en`, `wo` en français).
- [x] Tests dans `LeaseTest` et `LeaseFromBookingTest`.

## Critères d'acceptation

- [x] AC1 — Location à loyer vide ou nul, vente à prix vide ou nul : 422 sur le champ.
- [x] AC2 — Candidature sans montant : 422 qui nomme `monthly_rent` ; avec montant : 201.
- [x] AC3 — Offre d'achat sans prix : 422 qui nomme `sale_price`.

## Hors périmètre

- Un logement prêté à 0 F : la décision l'exclut.
- Les baux déjà créés sans loyer, et le renouvellement, qui recopie son parent.

## Notes d'implémentation

- Ablation : `<= 0` changé en `< 0`, huit tests rouges.
- Non-régression jouée sur 24 classes qui créent des baux par la route : 355 verts.
