---
id: TCK-3660
title: "Une annonce du Radar qui porte l'ancien nom d'un quartier ou d'une ville est rattachée"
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
    - "docs/models-spec.md#91-geoneighborhood-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-312--nom-de-lieu-saisi-ou-collecté-rattaché-après-un-renommage-ou-une-fusion"
tags: [back, radar, geo, referentiel, pistes]
---

## Objectif utilisateur

L'opérateur du Radar ne rattache plus à la main les annonces d'un quartier que la console a renommé.

## Contexte

Réf : **P312.05** du fichier de pistes. `RadarNeighborhoodMatcher` ne lisait que `name` : une annonce retenue par une cible (TCK-3440 y lit les anciens noms) restait sans quartier et sans suggestion.

## Contraintes strictes (métier)

- Le nom courant d'un quartier approuvé l'emporte ; une proposition ou un refusé au même nom ne fait pas foi et n'empêche pas l'ancien nom.
- Plusieurs quartiers pour un ancien nom : des suggestions, jamais un choix.
- Les accents restent distincts pour rattacher (ADR-0062 § 1).

## Delta à produire

- [x] `RadarNeighborhoodMatcher` : rattachement et villes par nom courant puis `former_names` ; suggestions sur toutes les écritures ; l'expression SQL recopiée passe par `GeoNeighborhoodResolver::sqlCle()`.

## Critères d'acceptation

- [x] AC1 — « POINT-E » après renommage en « Cité des Arts » : rattaché, avec ou sans ville.
- [x] AC2 — Deux quartiers au même ancien nom : aucun rattachement, deux suggestions ; fusionnés, un rattachement.
- [x] AC3 — Ancien nom d'une ville : la recherche est bornée à elle.

## Hors périmètre

- Les annonces déjà lues ne sont pas relues d'office : leur quartier se corrige à la relecture.

## Notes d'implémentation

- Ablations : ancien nom de ville, ancien nom de quartier, suggestions → 1, 2 et 1 rouges.
