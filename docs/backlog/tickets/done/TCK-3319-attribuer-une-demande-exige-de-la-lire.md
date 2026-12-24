---
id: TCK-3319
title: "Attribuer une demande de contact exige de la lire"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#67-propertycontactlead-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
tags: [api, crm, autorisation]
---

## Contexte

Réf **P273.01**. `PropertyContactLeadPolicy::assign` ne demandait que `crm.assign`. Un agent dont le rôle
retire `crm.view_all` s'attribuait donc la demande d'un collègue, et en lisait le nom, le téléphone et l'e-mail.

## Décision du porteur

> `assign` exige `view` ; `view` et la liste ouvrent les demandes sans destinataire à qui tient `crm.assign`, pour que la vue « Non attribuées » serve ; tests : agent sans `crm.view_all` et avec `crm.assign` → demande d'un autre 403 sans donnée, la sienne 200, sans destinataire lue et attribuée 200 ; sans `crm.assign` → 403 ; spec : ADR-0031, amendée par la session

## Critères d'acceptation

- [x] Agent sans `crm.view_all`, avec `crm.assign` : la demande d'un collègue rend 403, sans donnée ; la sienne 200.
- [x] Une demande sans destinataire se lit, se liste et s'attribue par qui tient `crm.assign`.
- [x] Sans `crm.assign`, 403.
- [x] La liste et la fiche suivent la même règle (`ListeEtFicheParityTest`).

## Notes d'implémentation

- `assign` = la console, ou `crm.assign` dans l'agence active **et** `view`. `scopeIndex` reprend la branche des
  demandes sans destinataire, que `filter[unassigned]` affine.
- Ablation : `view` retiré d'`assign`, branche sans destinataire retirée de `view`, puis de la liste, puis
  `whereNull('recipient_user_id')` retiré de la liste ; un rouge chaque fois.

## Reste

- Une demande adressée à un agent parti reste illisible à qui tient `crm.assign` sans `crm.view_all` : la décision
  ne vise que les demandes sans destinataire.
