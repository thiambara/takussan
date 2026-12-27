---
id: TCK-3893
title: "Une étape de mise en service faite, l'accueil nomme la suivante"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

L'administrateur qui revient à l'accueil après avoir déposé le logo y lit l'étape suivante, pas celle qu'il vient de faire.

## Contexte

Réf : **P323.05** du fichier de pistes. Le bandeau de l'accueil lit l'état de la mise en service au navigateur et le tenait pour frais cinq minutes. Aucun geste ne périmait cette lecture.

## Contraintes strictes (métier)

- Les étapes, leur ordre et leur destination ne changent pas : l'API reste seule à dire ce qui est fait.

## Delta à produire

- [x] `BandeauMiseEnService` relit l'état à chaque montage (`staleTime: 0`).

## Critères d'acceptation

- [x] AC1 — Bandeau « 0/2 · Ajoutez le logo de l'agence », logo déposé, accueil rouvert : « 1/2 », et la commission est nommée.

## Hors périmètre

- La carte de « Rapports » : le serveur y amorce déjà la lecture à chaque visite.

## Notes d'implémentation

- Relire à chaque montage plutôt que périmer geste par geste : une étape peut être faite par un autre que l'administrateur (dossier vérifié, invitation acceptée), et aucun geste de ce navigateur ne le verrait.
- Le bandeau montre l'ancien état le temps de la relecture, puis le nouveau : pas de saut de mise en page à l'ouverture.
- L'état d'avant le correctif tient lieu d'ablation : une ligne, et le test est rouge sans elle.
