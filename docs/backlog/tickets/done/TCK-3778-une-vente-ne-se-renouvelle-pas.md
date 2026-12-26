---
id: TCK-3778
title: "Une vente ne se renouvelle pas"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, renouvellement, pistes]
---

## Objectif utilisateur

« Renouveler » n'est plus offert sur une vente, et aucune seconde vente ne naît d'une première.

## Contexte

Réf : **P326.05** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). `renouvelable()` ne lisait que le statut, et `renew()` recopiait `type` et `sale_price`.

## Décision du porteur

> une vente ne se renouvelle pas : refus dans `renouvelable()` avec un code propre, `abilities.renew` faux ; `parentARelever()` refuse aussi le renouvellement de vente déjà en attente de signature ; la branche vente de `refuserUnSecond()` perd son exception ; tests : vente active puis `expired` → `renew` faux, `POST` refusé, contrat inchangé ; renouvellement de vente en attente → activation refusée ; location inchangée ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `GestesDuBail::renouvelable()` écarte la vente : `abilities.renew` faux.
- [x] `POST /api/leases/{lease}/renew` sur une vente : 422 `lease.sale_not_renewable`.
- [x] `LeaseRenewalService::parentARelever()` refuse (409, même code) le renouvellement de vente déjà en attente de signature.
- [x] La branche vente de `BauxEnCours::placePrise()` perd l'exception du contrat renouvelé.

## Critères d'acceptation

- [x] Vente active, puis `expired` → `renew` faux, `POST` refusé, contrat inchangé.
- [x] Renouvellement de vente en attente → activation refusée, les deux contrats inchangés.
- [x] Location inchangée.

## Hors périmètre

- Résilier les renouvellements de vente déjà en attente : ils se referment à la main.
- Les secondes ventes déjà nées d'un renouvellement.

## Notes d'implémentation

- Le refus au renouvellement passe avant celui du statut : il dit pourquoi, et sa voie de sortie (annuler, puis refaire).
- `parentARelever()` lisait la constante des statuts et non `renouvelable()` : le contrôle y est propre, avant tout verrou du parent.
- La fiche lit `abilities.renew` : aucun changement au front.
- Ablations, une par une : l'offre, le refus de `renew`, celui de l'activation, l'exception retirée → 1 rouge chacune.
