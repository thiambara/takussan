---
id: TCK-3911
title: "Chaque titre d'onglet des rapports et de la console finit par le nom du produit"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0156-au-changement-de-page-la-coque-annonce-place-le-focus-et-rend-la-position.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [front, console, titres, pistes]
---

## Objectif utilisateur

L'onglet du navigateur dit le mot que la page porte, et de quel espace elle vient.

## Contexte

Réf : **P337.06** du fichier de pistes.

## Décision du porteur (déléguée)

« les titres d'onglet finissent tous par le nom du produit : la mise en page des rapports pose `default` et le modèle « %s — Takussan » ; les neuf titres du Radar gardent leurs mots et finissent par « · Console Takussan », « — Radar » devenant « · Radar » ; « Demandes de droits · Console Takussan » ; la page des règles dit « Règles · Alertes · Console Takussan » ; pas de modèle dans la mise en page de la console, les clés gardent leur titre entier ; `/app/visits` et `/app/properties` prennent pour l'onglet le mot du H1 que la personne voit, par le même test de rôle que la page ; textes en `fr` et `en`, le `wo` reprenant le français là où il le reprend déjà ; garde : tout titre de la console finit par le nom de la console, et tout onglet des rapports par « — Takussan » ; reste : le mot de l'onglet pour « Maintenance » et « Carnet prestataires », le titre d'une adresse inconnue de la console, et le titre commun à l'accueil du Radar et aux annonces »

## Contrat de données

Aucun appel neuf : le rôle est celui que la page lit déjà.

## Direction UX / Artistique

Titres d'onglet seulement ; aucun titre de page ne change.

## Contraintes strictes (métier)

- Aucun texte wolof ne se réécrit : « Laaj ci sañ-sañ — Konsol Takussan » garde son tiret.

## Delta à produire

- [x] Les rapports : `default` et modèle dans la mise en page de la section.
- [x] Les neuf titres du Radar, les demandes de droits, les règles d'alerte.
- [x] `/app/visits` et `/app/properties` : le mot du H1, par le test de rôle de la page.

## Critères d'acceptation

- [x] AC1 — chaque onglet des rapports finit par « — Takussan », calculé par le code de Next.
- [x] AC2 — chaque titre de la console finit par le nom de la console, dans les trois langues.
- [x] AC3 — les alertes et leurs règles ont deux titres.
- [x] AC4 — l'onglet des visites et des biens dit le H1, pour chaque rôle.

## Hors périmètre

- L'anglais écrit « Takussan console » ou « Takussan Console » selon la page : la garde ignore la casse.

## Reste à faire

le mot de l'onglet pour « Maintenance » et « Carnet prestataires », le titre d'une adresse inconnue de la console, et le titre commun à l'accueil du Radar et aux annonces

## Notes d'implémentation

- Les clés `metaTitle` des visites et des biens, que plus rien ne lit, sont retirées des trois dictionnaires.
- Avant le correctif, les mêmes tests : 18 rouges sur 76.
