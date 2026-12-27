---
id: TCK-4081
title: "À grande police, l'assistant, les pages par lien et les rapports ne coupent plus rien, et une longitude se tape"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-381--lassistant-de-publication-les-pages-par-lien-et-les-graphiques-à-grande-police"
tags: [front, accessibilite, publication, paiements, rapports, pistes]
---

## Objectif utilisateur

Une personne qui agrandit la police de son navigateur publie, paie et lit ses chiffres sans texte coupé ni geste caché ; et taper une longitude ne fait plus tomber la page.

## Contexte

Réf : **P381.01**, **P381.02**, **P381.03**, **P381.04**, **P381.05**, **P381.06** du fichier de pistes. Des seuils et des grilles pensés à 16 px coupaient des textes à 20 et 24 px ; le « - » d'une longitude partait tel quel à la carte.

## Décision du porteur (déléguée)

> Le repli (`flex-wrap`) plutôt qu'un seuil, partout où la largeur du texte décide.
>
> Le plantage de la longitude est corrigé ici : trouvé en parcourant l'assistant.

## Contraintes strictes (métier)

- Aucun changement visible à 16 px dès 360 px, sauf les deux gestes de la quittance, qui se replient quand ils débordaient.
- Seuils en `rem`, qui suivent la police.

## Delta à produire

- [x] `ChampsPosition` : la carte ne reçoit que des nombres.
- [x] Assistant : pied, types de bien, caractéristiques et dépôt de photos.
- [x] Pages par lien : en-tête, paiement, réclamation, geste d'un fil.
- [x] Rapports : tuiles et choix du graphique.

## Critères d'acceptation

- [x] AC1 — Latitude « 14,7 », longitude « -17,4 » au clavier → la page reste, l'épingle se pose.
- [x] AC2 — 24 px, 390 px : « Continuer » et « Appartement » entiers, « Appeler » sous le numéro de l'agence, mention sous le nom.
- [x] AC3 — 320 px, police normale : « Appartement » tient dans sa case.

## Hors périmètre

- Les listes d'argent et d'impayés d'une agence à 24 px : noms et biens y sont coupés par des points de suspension.
