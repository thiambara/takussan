---
id: TCK-3335
title: "Une délégation n'est en vigueur que si son auteur est encore du personnel de l'agence"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2202]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
    - "docs/adr/0035-l-absence-est-une-delegation-qui-n-accorde-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [api, autorisation, delegations, securite, pistes]
---

## Objectif utilisateur

Un membre délégué par un administrateur suspendu ou parti ne voit plus les données de l'agence, comme il n'en a plus les droits.

## Contexte

Réf : **P275.04** du fichier de pistes. Les capacités d'une délégation suivaient son auteur, le périmètre (`isStaffAt`, `scopeEnVigueur`) ne lisait que le délégué : un bailleur délégué `agent` lisait encore baux, brouillons, pièces et absences après le départ de l'administrateur. Critères accordés : V2, V6 (ADR-0031 amendé).

## Décision du porteur

> une délégation n'est en vigueur que si son auteur est encore du personnel de l'agence par un profil actif, administrateur principal compris : `scopeEnVigueur`, et donc `isStaffAt`, le jugent ; le délégué perd la vue de l'agence en même temps que les capacités ; tests : le tableau du constat, auteur actif, suspendu, retiré, réactivé ; spec : ADR-0031 § A, amendée par la session

## Hypothèses (mode sans humain)

- « Administrateur principal compris » : il se juge comme les autres, par son profil actif. Il ne se suspend ni ne se retire, et en base de dev les quatre en ont un (mesuré).
- Une absence n'est pas jugée sur son auteur : ADR-0035, amendement du 2026-12-23, § 2.

## Delta à produire

- [x] `RoleDelegation::scopeAuteurEnPoste()` : profil d'agent ou d'admin actif de l'auteur, dans l'agence.
- [x] `scopeEnVigueur()` l'exige, sauf pour une absence : tous ses lecteurs suivent (`isStaffAt`, l'amorce, les listes, les destinataires, les approbateurs).
- [x] Tests : `DelegationEnVigueurTest`, tableau du constat par requêtes HTTP ; sept décors qui prêtaient une délégation d'un auteur étranger à l'agence.

## Critères d'acceptation

- [x] AC1 — Bailleur délégué `agent`, auteur actif ou réactivé : bail, brouillon et absences lus, fiche client créée.
- [x] AC2 — Auteur suspendu ou retiré, même resté bailleur de l'agence : 0 bail, 403 partout, comme sans délégation.
- [x] AC3 — L'absence déclarée par un membre parti route encore vers le remplaçant.

## Hors périmètre

- Révoquer la délégation au départ, et la montrer sans effet : P275.03 (TCK-3337).

## Notes d'implémentation

- Rouge avant correctif : suspendu et retiré, 1 bail au lieu de 0. Ablation de l'exception des absences → 1 rouge.
- Le bailleur du décor a une base propre : l'administrateur retiré y garde un profil de bailleur, ce qui prouve que « personnel » ne se lit pas comme « membre ».
- `PropertyContactLeadTest`, cas de la délégation échue : l'auteur du décor est désormais du personnel sans capacité, sans quoi le test passerait pour une autre raison que celle qu'il nomme.
