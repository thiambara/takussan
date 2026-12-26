---
id: TCK-3930
title: "Police du navigateur agrandie : plus aucun seuil d'écran ne se lit en pixels"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3926, TCK-3928]
blocks: [TCK-3932]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-338--police-agrandie-dans-la-console-la-réservation-lonboarding-et-app-avec-des-données"
tags: [front, console, super-admin, rapports, abonnement, reservation, recherche, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Une personne qui a agrandi la police de son navigateur voit partout une seule forme d'écran, téléphone ou bureau, jamais un mélange des deux.

## Contexte

Réf : **P338.04** du fichier de pistes. Dix-huit fichiers lisaient encore leur seuil en pixels : la dette nommée de TCK-3414. Sur la fiche d'une agence, les gestes d'abonnement étaient rendus sous `md`, contre la règle de TCK-3084 ; aux Rapports, la barre du bureau s'affichait sans la comparaison ni « Exporter ».

## Contraintes strictes

- Rien ne change à la police d'usine (16 px).
- Sous `md`, aucun geste d'abonnement n'est rendu, ni sur la page ni dans le menu (TCK-3084).

## Delta à produire

- [x] Les dix-huit fichiers lisent `src/lib/seuils-d-ecran.ts`.
- [x] Le hook à seuil en pixels est retiré.
- [x] La garde de TCK-3414 ne tolère plus aucune exception.

## Critères d'acceptation

- [x] AC1 — À 800 px (police 20) et 1000 px (police 24), la fiche d'une agence ne rend aucun geste d'abonnement, ni sur la page ni dans le menu.
- [x] AC2 — Aux mêmes fenêtres, les Rapports ont la ligne du mois du téléphone et pas la comparaison ; à 768 px (police 16) et 1152 px (police 24), l'inverse.
- [x] AC3 — À 1440 px et 24 px de police, le rail des filtres masqué ne demande pas son référentiel.
- [x] AC4 — La mesure de vitesse classe « téléphone » une fenêtre de 1366 px à 24 px de police, comme la barre du site.
- [x] AC5 — Aucun fichier de `src` ne lit un seuil d'écran en pixels.

## Hors périmètre

- La disposition du portefeuille de crédits : TCK-3932.

## Notes d'implémentation

- Avant le correctif, les cas d'AC1 à AC3 et la garde étaient rouges. AC4 a été ajouté avec le correctif : il est rouge sans lui par construction (1366 px dépasse 1023,98 px), non rejoué.
- Les tests qui répondaient au texte `767px` d'une requête simulent maintenant une fenêtre : ils ne peuvent plus être verts pour un seuil que le CSS ne lit pas.
- La garde ne voit que des requêtes écrites en toutes lettres ; une requête composée sans `px` littéral lui échappe.
