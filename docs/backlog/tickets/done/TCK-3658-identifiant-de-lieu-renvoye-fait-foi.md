---
id: TCK-3658
title: "Enregistrer un bien ouvert avant le renommage de son quartier ne l'en détache plus et ne le retire plus du site"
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
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#4-address"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-312--nom-de-lieu-saisi-ou-collecté-rattaché-après-un-renommage-ou-une-fusion"
tags: [back, geo, referentiel, biens, moderation, pistes]
---

## Objectif utilisateur

L'agent qui enregistre un bien ouvert avant un renommage garde son quartier, et son annonce reste en ligne.

## Contexte

Réf : **P312.04** du fichier de pistes. Le contrat écrit en tête de `GeoAddressCanonicalizer` réserve les règles 1 et 2 au texte modifié « sans identifiant fourni » ; le code jugeait « identifiant non modifié ». L'adresse passait à une proposition neuve, et l'annonce d'une agence qui modère quittait le site (ADR-0043 ne vise qu'une adresse réellement changée).

## Contraintes strictes (métier)

- Un identifiant posé par l'écriture fait foi, même égal à celui de la base, pour la ville comme pour le quartier.
- Il ne vaut que pour cette écriture.
- Un texte retapé sans identifiant suit les règles d'avant, anciens noms compris (TCK-3654).

## Delta à produire

- [x] `Address::identifiantFourni()` : retient qu'une écriture a posé `geo_city_id` ou `geo_neighborhood_id`.
- [x] `GeoAddressCanonicalizer` : règles 1 et 2 jugées sur « fourni », consommé après la canonisation.

## Critères d'acceptation

- [x] AC1 — Quartier renommé, adresse d'avant renvoyée, un autre quartier portant l'ancien nom : même quartier, aucune proposition, annonce toujours `available` en agence qui modère.
- [x] AC2 — Ville renommée, l'ancien nom porté par une autre ville : ville et quartier gardés, avec ou sans `geo_city_id` dans le corps.
- [x] AC3 — Texte retapé sans identifiant : le quartier change, et l'annonce repasse en file.

## Hors périmètre

- Une adresse libre, sans identifiant : TCK-3654.

## Notes d'implémentation

- Retenu par un mutateur d'`Address` et non par le contrôleur : toute écriture passe par le crochet `saving`, et `isDirty()` ne distingue pas « renvoyé tel quel » de « absent ».
- TCK-3654 seul rattachait déjà le quartier par son ancien nom ; les tests posent donc un second lieu au même nom, sans quoi ils seraient verts sans ce correctif.
- Ablations, une par une : ville, quartier, quartier sous la règle de la ville, oubli après l'écriture → 1 rouge chacune.
