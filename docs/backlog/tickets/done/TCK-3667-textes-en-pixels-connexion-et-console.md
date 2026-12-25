---
id: TCK-3667
title: "Police du navigateur agrandie : les textes de la connexion et de l'accueil de la console grandissent aussi"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-307--police-du-navigateur-agrandie-et-zoom-de-200-"
tags: [front, accessibilite, connexion, console, pistes]
---

## Objectif utilisateur

La personne qui agrandit la police de son navigateur lit tous les textes de la connexion et de l'accueil de la console à la taille choisie.

## Contexte

Réf : **P307.06** du fichier de pistes. 64 tailles de texte étaient écrites en pixels, dans onze fichiers : « Mot de passe oublié ? » restait à 13 px quand le libellé voisin passait à 21. ADR-0107 § 4 l'écrit : le texte en `text-[Npx]` passe en `rem` calculé, au même rendu.

## Delta à produire

- [x] Ces 64 tailles par les jetons nommés de `globals.css` (`text-ui`, `text-corps`…), ou en `rem` là où aucun jeton n'existe (36 px).
- [x] Garde : aucun `text-[Npx]` dans les sources du front.

## Critères d'acceptation

- [x] AC1 — À 24 px de police, ces textes grandissent dans la même proportion que les autres.
- [x] AC2 — Rien ne change à 16 px.

## Hors périmètre

- Les étiquettes de la carte : leur texte tient à des gabarits et à un regroupement calculés en pixels.

## Notes d'implémentation

- Les jetons ne posent pas d'interligne, comme `text-[Npx]` : le rendu à 16 px est le même.
- La bande de titre de « À traiter » au téléphone passe aussi en `rem` (34 px à 16 px) : son titre, désormais agrandi, en serait sorti.
- Relevé au navigateur sur la connexion (1366 px de large) : titre à 36 px à 16 px de police, 42 à 24 (28 avant) ; « Mot de passe oublié ? » à 13 puis 19,5 px. L'accueil de la console n'a pas été ouvert au navigateur.
- La garde, écrite d'abord, listait les 64 occurrences ; elle rougit dès qu'une seule revient.
