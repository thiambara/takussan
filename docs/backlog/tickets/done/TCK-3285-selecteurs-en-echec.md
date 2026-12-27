---
id: TCK-3285
title: "Six sélecteurs disent leur lecture en échec au lieu de « aucun choix »"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, formulaires, erreurs, pistes]
---

## Objectif utilisateur

Un champ dont la liste n'est pas lue le dit et se relance, au lieu d'inviter à recréer ce qui existe.

## Contexte

Réf : **P269.11** du fichier de pistes. Lectures en 500, sans alerte : biens et locataires d'un bail neuf, bailleurs d'un bien, membres d'une délégation, carnet d'un prestataire à relancer, absences d'un remplaçant, dossier KYC ouvert par son adresse.

## Delta à produire

- [x] `EchecDeLecture` à la place du texte vide des six champs.
- [x] `?customer=` en panne : le locataire se relit ; refusé (403) ou absent (404), il reste écarté (TCK-2643).
- [x] Absences non lues : la liste des remplaçants reste offerte, sans « aucune absence prévue ».
- [x] KYC : seul un 404 dit « introuvable », même quand la file est vide.

## Critères d'acceptation

- [x] AC1 — Chaque sélecteur rendu en 500 le dit avec « Réessayer ».
- [x] AC2 — Aucun droit ni choix par défaut ne change.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- Ablation : 8 rouges sur 8 ; les deux tests en 403 et 404 restent verts, ils gardent le comportement voulu.
