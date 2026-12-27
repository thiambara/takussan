---
id: TCK-3901
title: "L'étape changée sur la fiche d'un client se lit au pipeline et dans « Ma journée »"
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
    - "docs/features.md#16-crm--relation-client"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

L'agent qui change l'étape d'un client sur sa fiche le retrouve dans la bonne colonne du pipeline, et ses comptes de « Ma journée » à jour.

## Contexte

Réf : **P323.07** du fichier de pistes. Le geste ne relisait que l'activité et le fil de la fiche. Le commentaire de `journee.ts` disait déjà que les suggestions se relisent après une fiche modifiée : c'était faux.

## Contraintes strictes (métier)

- Un changement refusé ne relit rien.
- Le motif d'une étape terminale et ses contrôles ne changent pas.

## Delta à produire

- [x] Le pipeline entre dans la famille « client » de la table des clés.
- [x] `CustomerStageControl` périme cette famille, au lieu de deux clés écrites à la main.

## Critères d'acceptation

- [x] AC1 — Étape passée de « Prospect » à « Qualifié » sur la fiche : la carte est dans la colonne « Qualifié », plus dans « Prospect ».
- [x] AC2 — Statistiques, relances, prospects et suggestions se relisent une fois chacun.
- [x] AC3 — Changement refusé : aucune lecture refaite.

## Hors périmètre

- Les autres gestes d'un client qui partent par `useMutation` (référent, étape proposée) : TCK-3897.

## Notes d'implémentation

- La modification de la fiche périme déjà `['customers']` depuis TCK-3891 ; elle gagne ici le pipeline.
- L'état d'avant le correctif tient lieu d'ablation : la carte restait dans l'ancienne colonne.
