---
id: TCK-3852
title: "L'accueil de l'agence montre tout ce qui attend sur un écran, le plus urgent d'abord"
status: todo
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3851]
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models:
    - "docs/models-spec.md#3-property"
tags: [front, design, fidelite, assemblee]
---

## Objectif utilisateur

L'administration d'une agence voit en ouvrant l'application tout ce qui attend, en commençant par l'argent en retard.

## Origine

Maquette « Assemblée » validée par le porteur le 2026-12-26. Plan : [`2026-12-26-trois-ecrans-assembles.md`](../../../plans/2026-12-26-trois-ecrans-assembles.md).

## Contrat de données

Aucun endpoint touché. Les nombres, les files et les droits sont ceux que l'accueil lit aujourd'hui.

## Direction UX

Maquette `nd-agence`, approche `e`, états `vide`, `neuve`, `long`. Un seul panneau « À faire », dans cet ordre : impayés, visites,
demandes, à valider, agence. Chaque rangée commence par son délai.

## Critères d'acceptation

- [ ] AC1 — À 1280 × 900, le panneau « À faire » de la maquette, impayés compris, est entier au premier écran.
- [ ] AC2 — Au téléphone, les impayés viennent en premier, avec leurs tranches.
- [ ] AC3 — « Relancer tout » est le seul bouton plein de l'écran quand il y a des impayés ; sans impayé, la file suivante prend la tête.
- [ ] AC4 — Un geste refusé ne laisse que « Voir » ; chargement, file en échec et « Tout est à jour » ont la forme du panneau.
- [ ] AC5 — Les accueils des autres profils ne changent pas.

## Critères communs

- [ ] Chaque ligne de l'inventaire de la maquette est cochée, ou l'écart est écrit dans ce ticket avec sa raison.
- [ ] Les tests existants de l'écran restent verts ; un test qui décrit l'ancienne composition est adapté, jamais affaibli.
- [ ] À 360, 390, 768, 1024, 1280 et 1440 : ni débordement horizontal, ni contrôle recouvert, cibles de 44 px au téléphone.
- [ ] Contraste, focus visible, ordre de lecture et noms accessibles tenus ; textes en `fr` et `en`, texte français en `wo`.
- [ ] Captures avant et après jointes à la PR.
