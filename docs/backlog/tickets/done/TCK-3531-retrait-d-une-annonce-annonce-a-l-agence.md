---
id: TCK-3531
title: "Le retrait d'une annonce par la plateforme est annoncé à l'agence"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3053]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [api, moderation, notifications, pistes]
---

## Objectif utilisateur

L'agence apprend que la plateforme a retiré une de ses annonces, et pourquoi.

## Contexte

Réf : **P297.04** du fichier de pistes. La console affiche « L'agence sera prévenue » ; seul le titulaire du bien l'était, c'est-à-dire le bailleur d'un bien confié. Classement : A1, la spec dit « agence prévenue ».

## Delta à produire

- [x] `notifyOutcome` envoie le même avis, avec le même motif, au titulaire et aux administrateurs actifs de l'agence, chacun une fois.

## Critères d'acceptation

- [x] Bien au nom du bailleur : le bailleur et l'administrateur reçoivent l'avis et le motif, par le retrait (masqué, supprimé), le signalement et le doublon.
- [x] Administrateur suspendu, agent non titulaire : rien.
- [x] Administrateur titulaire du bien : un seul avis.

## Hors périmètre

- Le texte « Votre annonce… » est celui du titulaire ; l'agence reçoit le même.

## Notes d'implémentation

- Ablations : code d'origine, les quatre voies rougissent ; sans le dédoublonnage, le cas de l'administrateur titulaire rougit seul.
- `PropertyReportDecisionTest` comptait deux envois : trois désormais, le troisième vérifié.
