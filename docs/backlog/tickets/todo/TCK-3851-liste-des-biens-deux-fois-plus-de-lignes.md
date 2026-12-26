---
id: TCK-3851
title: "La liste des biens montre deux fois plus de biens par écran"
status: todo
phase: P1
family: front
estimate: L
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3850]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
tags: [front, design, fidelite, assemblee]
---

## Objectif utilisateur

Une agence parcourt son portefeuille sans défiler sans cesse : deux fois plus de biens par écran, chaque ligne restant lisible.

## Origine

Maquette « Assemblée » validée par le porteur le 2026-12-26. Plan : [`2026-12-26-trois-ecrans-assembles.md`](../../../plans/2026-12-26-trois-ecrans-assembles.md).

## Contrat de données

Aucun endpoint touché, aucun champ neuf : les filtres, le tri et les comptes restent ceux d'aujourd'hui.

## Direction UX

Maquette `nd-biens`, approche `e`, états `vide`, `selection`, `bilan`, `filtres`, `long`.

- Rangées d'une ligne à la souris ; au doigt, dont une tablette en largeur de bureau, des rangées plus hautes avec des cibles de 44 px.
- Les tuiles d'occupation deviennent une bande qui filtre ; la rangée entière ouvre la fiche.
- Les filtres se déplient au-dessus du tableau, fermés par défaut ; la barre de sélection prend la place de la barre d'outils.

## Critères d'acceptation

- [ ] AC1 — À 1280 × 900 en Gestion, au moins 17 biens entiers au premier écran pour l'administration d'agence.
- [ ] AC2 — La rangée entière ouvre la fiche, par un vrai lien ; la case, « ⋯ » et les boutons gardent leur propre geste, clavier compris.
- [ ] AC3 — Avec un pointeur grossier, chaque cible fait 44 px.
- [ ] AC4 — Un texte coupé se lit en entier au survol et au focus.
- [ ] AC5 — Vue du bailleur, portefeuille vide, chargement, erreur et feuille de filtres du téléphone gardent leur contenu, dans la nouvelle
  composition.
- [ ] AC6 — Filtre d'occupation, sélection, tri et mode survivent à l'adresse et au retour comme aujourd'hui.

## Critères communs

- [ ] Chaque ligne de l'inventaire de la maquette est cochée, ou l'écart est écrit dans ce ticket avec sa raison.
- [ ] Les tests existants de l'écran restent verts ; un test qui décrit l'ancienne composition est adapté, jamais affaibli.
- [ ] À 360, 390, 768, 1024, 1280 et 1440 : ni débordement horizontal, ni contrôle recouvert, cibles de 44 px au téléphone.
- [ ] Contraste, focus visible, ordre de lecture et noms accessibles tenus ; textes en `fr` et `en`, texte français en `wo`.
- [ ] Captures avant et après jointes à la PR.
