---
id: TCK-3662
title: "L'observatoire et le classement du Radar comptent un quartier fusionné avec sa cible"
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
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#114-radarlistingsnapshot-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-312--nom-de-lieu-saisi-ou-collecté-rattaché-après-un-renommage-ou-une-fusion"
tags: [back, radar, observatoire, geo, pistes]
---

## Objectif utilisateur

L'opérateur lit le vrai manque d'offre d'un quartier après une fusion.

## Contexte

Réf : **P312.06** du fichier de pistes. Les instantanés gardent l'identifiant du jour de la collecte, alors qu'une fusion déplace les adresses des biens : l'écart d'offre comparait deux quartiers différents (TCK-1052, décision du porteur : un quartier fusionné désigne sa cible).

## Contraintes strictes (métier)

- Les instantanés ne sont pas réécrits : la cible se lit à la lecture.
- L'observatoire ne lit toujours aucune colonne personnelle (ADR-0083).

## Delta à produire

- [x] `RadarObservatory` : identifiant ramené à sa cible dans le marché, et dans le filtre `neighborhood_id`, catalogue compris.
- [x] `RadarAdvertiserRanking` : même règle, pour l'instantané comme pour l'extraction relue.

## Critères d'acceptation

- [x] AC1 — Deux annonces à « Point E », une à « Fann », un bien public, fusion après la collecte : une ligne, 3 contre 1, manque de 2 ; une ligne aussi au prix au m² et au temps de mise sur le marché.
- [x] AC2 — Filtre par la cible ou par l'ancien identifiant : les trois annonces.
- [x] AC3 — Classement : un quartier, trois annonces.

## Hors périmètre

- Un quartier refusé après la collecte reste compté sous son nom.

## Notes d'implémentation

- Une étape de fusion suffit : `fusionner()` repointe ce que la source avait absorbé.
- Ablations : cible dans le marché, cible du filtre, cible du classement → 1 rouge chacune.
