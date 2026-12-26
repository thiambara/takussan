---
id: TCK-3850
title: "La fiche d'un bien montre le prix, le coût d'entrée et la visite sans défiler"
status: todo
phase: P1
family: front
estimate: L
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#3-property"
tags: [front, design, fidelite, assemblee]
---

## Objectif utilisateur

Un visiteur qui ouvre une annonce voit tout de suite combien elle coûte, ce qu'il paie à l'entrée et comment la visiter.

## Origine

Maquette « Assemblée » validée par le porteur le 2026-12-26. Plan : [`2026-12-26-trois-ecrans-assembles.md`](../../../plans/2026-12-26-trois-ecrans-assembles.md).

## Contrat de données

Aucun endpoint touché. Le coût d'entrée s'affiche tel que l'API le sert ; sa règle de calcul change à part (piste P333.01).

## Direction UX

Maquette `nd-fiche`, approche `e`, états `vente`, `loue`, `longue`, `limite`.

- **Ordinateur** : une grande photo et une bande de photos à gauche, la carte de décision à droite dès le premier écran.
- **Téléphone** : contrat et compteur sur la photo, « Comparer » à côté du favori, caractéristiques en une ligne sous le titre, lignes du
  coût d'entrée toujours visibles, vues et référence au pied des caractéristiques.

## Critères d'acceptation

- [ ] AC1 — À 1280 × 900, prix, total à l'entrée et « Demander une visite » sont entiers au premier écran, location comme vente.
- [ ] AC2 — À 390 × 844, prix, titre, coût d'entrée et barre d'action sont entiers au premier écran.
- [ ] AC3 — La galerie rend 0, 1, 2, 3, 4, 5 photos et plus sans trou ni photo étirée ; « Voir toutes les photos » garde son compte.
- [ ] AC4 — L'étage se lit « 3 / 5 » quand l'étage et le nombre d'étages sont connus, et la note suit le format de la langue (« 4,6 »).
- [ ] AC5 — Statuts, « En vedette », « Urgent », « Baisse de prix », « Neuf », « Sur plan », séjour court, propre annonce et plusieurs numéros
  gardent leur comportement.
- [ ] AC6 — La photo principale reste l'image prioritaire ; aucun décalage de mise en page au chargement.

## Critères communs

- [ ] Chaque ligne de l'inventaire de la maquette est cochée, ou l'écart est écrit dans ce ticket avec sa raison.
- [ ] Les tests existants de l'écran restent verts ; un test qui décrit l'ancienne composition est adapté, jamais affaibli.
- [ ] À 360, 390, 768, 1024, 1280 et 1440 : ni débordement horizontal, ni contrôle recouvert, cibles de 44 px au téléphone.
- [ ] Contraste, focus visible, ordre de lecture et noms accessibles tenus ; textes en `fr` et `en`, texte français en `wo`.
- [ ] Captures avant et après jointes à la PR.
