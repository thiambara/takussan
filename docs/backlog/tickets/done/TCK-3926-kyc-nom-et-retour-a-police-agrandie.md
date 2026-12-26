---
id: TCK-3926
title: "Police du navigateur agrandie : un dossier KYC ouvert garde le nom de l'agence et son retour"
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
tags: [front, console, super-admin, kyc, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Un opérateur qui a agrandi la police de son navigateur sait de quelle agence il instruit le dossier, et revient à la file.

## Contexte

Réf : **P338.01** du fichier de pistes. L'en-tête du téléphone se déclarait sous 768 pixels, celui de la tablette paraît dès `md`, en `rem` : entre les deux (768 à 1151 px à 24 px de police), ni nom, ni retour, ni « Ouvrir la fiche ».

## Contraintes strictes

- Rien ne change à la police d'usine (16 px).

## Delta à produire

- [x] Le seuil du dossier KYC en `rem`, par `src/lib/seuils-d-ecran.ts`.
- [x] Le fichier sort de la dette de la garde de TCK-3414.

## Critères d'acceptation

- [x] AC1 — À 800 px (police 20), 1000 et 1151 px (police 24), la barre de la coque porte le nom de l'agence, le retour à la file et « Ouvrir la fiche ».
- [x] AC2 — À 768 px (police 16) et 1152 px (police 24), rien n'est déclaré : la barre du panneau suffit.

## Hors périmètre

- Les autres fichiers de la dette : TCK-3928 et TCK-3930.

## Notes d'implémentation

- Ablation : seuil remis à 767 px, les trois cas à police agrandie rouges, le témoin à 700 px et 16 px vert.
- Les tests du téléphone de la page simulent désormais une fenêtre (`simulerLaFenetre`), et non le texte d'une requête.
