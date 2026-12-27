---
id: TCK-3256
title: "Document partagé protégé : « Ouvrir le document » se pose sur le clavier"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: ["TCK-3254"]
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Le destinataire d'un document protégé tape son mot de passe et voit le bouton qui ouvre le document.

## Contexte

Réf : **P270.05** du fichier de pistes.

Le champ prend le focus à l'arrivée, clavier ouvert, et le bouton est dans la barre collée en bas (`BasDeLien`), donc
dessous. La page ne s'abonnait pas à la mesure de la fenêtre. ADR-0133 § 13.

## Décision du porteur

> `BasDeLien` se pose sur le clavier en saisie, et la page du document protégé s'abonne à la mesure ; le bouton reste sous le pouce hors saisie (TCK-2514) ; les cinq autres écrans qui emploient `BasDeLien` ne changent pas hors saisie ; tests : page protégée en saisie, barre portant son réglage, envoi par Entrée gardé ; spec : ADR-0133, amendée par la session

## Delta à produire

- [x] `BasDeLien` se pose sur le clavier en saisie.
- [x] La page du document protégé s'abonne à la mesure, et le champ reste au-dessus de la barre.

## Critères d'acceptation

- [x] AC1 — Clavier simulé, à 390 × 844, 360 × 740 et 844 × 390 : le champ et « Ouvrir le document » sont dans la fenêtre visible.
- [x] AC2 — Hors saisie, le bouton reste sous le pouce (TCK-2514), et les cinq autres écrans qui emploient `BasDeLien` ne changent pas.
- [x] AC3 — La touche Entrée envoie toujours le mot de passe.

## Hors périmètre

- L'abonnement des cinq autres écrans : on n'y tape pas juste avant d'employer la barre.
- L'essai sur un vrai téléphone.

## Notes d'implémentation

- Les deux réglages partagés avec le tunnel quittent `fenetre.ts` pour `barre-sur-le-clavier.ts` : `fenetre.ts` est un module client, et `BasDeLien` n'en est pas un. Rendu par un composant serveur, il aurait reçu une référence client à la place de la chaîne.
- Banc temporaire, retiré : bouton de 672 à 720 sans le réglage (clavier à 508), de 448 à 496 avec ; à 360 × 740, de 568 à 616 (clavier à 404), puis de 344 à 392, le champ remontant de 309 à 244 pour rester au-dessus.
- Le test joue l'envoi par Entrée, que la mesure n'avait que lu.
