---
id: TCK-3928
title: "Police du navigateur agrandie : la file des paiements montre ses lignes"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: [TCK-3930]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-338--police-agrandie-dans-la-console-la-réservation-lonboarding-et-app-avec-des-données"
tags: [front, console, super-admin, paiements, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Un opérateur qui a agrandi la police de son navigateur voit les paiements en échec ou en retard, sous une forme ou une autre.

## Contexte

Réf : **P338.02** du fichier de pistes. La table paraît dès `md`, en `rem` ; les cartes ne se montaient que sous 768 pixels : entre les deux, aucune ligne.

## Contraintes strictes

- Rien ne change à la police d'usine (16 px).
- Aucun montant n'est recalculé.

## Delta à produire

- [x] Le seuil de la page Paiements en `rem`, d'où descend celui de la file.
- [x] Le fichier sort de la dette de la garde de TCK-3414.

## Critères d'acceptation

- [x] AC1 — À 800 px (police 20), 1000 et 1151 px (police 24), les lignes sont en cartes, avec la fenêtre et l'heure de mise à jour.
- [x] AC2 — À 768 px (police 16) et 1152 px (police 24), la table seule, avec le choix de la période.

## Hors périmètre

- Le choix de la période au téléphone, que la maquette n'a pas.

## Notes d'implémentation

- Ablation : seuil remis à 767 px, les trois cas à police agrandie rouges, le témoin à 700 px et 16 px vert.
