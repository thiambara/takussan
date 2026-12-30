---
id: TCK-3258
title: "Le tiroir des filtres suit le clavier : « Voir N biens » reste visible"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: ["TCK-3250"]
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Le visiteur qui tape un budget dans les filtres voit toujours « Voir N biens » au-dessus du clavier.

## Contexte

Réf : **P270.04** du fichier de pistes.

Le tiroir des filtres est écrit à la main : le réglage de saisie des primitives ne l'atteignait pas, et sur la fiche
d'une agence ou d'un agent, rien n'abonnait l'écran à la mesure de la fenêtre. ADR-0133 § 13.

## Décision du porteur

> le tiroir des filtres garde sa forme et son retour arrière (TCK-556), et reçoit le réglage de saisie des primitives : il tient dans la fenêtre visible, son corps défile, « Voir N biens » reste au-dessus du clavier ; il monte `SuiviDeLaFenetre`, ce qui l'abonne aussi sur la fiche d'une agence ou d'un agent ; à livrer avec ou après P270.01 ; tests : réglage et abonnement présents, retour arrière inchangé ; spec : ADR-0133, amendée par la session

## Delta à produire

- [x] Le tiroir s'abonne à la mesure tant qu'il est ouvert, sur toute page.
- [x] En saisie, il se pose sur le clavier et tient dans la fenêtre visible ; son corps défile, son pied reste.
- [x] Le montant focalisé est ramené en vue.

## Critères d'acceptation

- [x] AC1 — Clavier simulé, à 390 × 844, 360 × 740 et 820 × 1180 : le montant et « Voir N biens » sont dans la fenêtre visible.
- [x] AC2 — La forme du tiroir et son retour arrière (TCK-556) ne changent pas.

## Hors périmètre

- Le passage par `FeuilleDuBas`, qui changerait la forme du tiroir.
- L'essai sur un vrai téléphone.

## Notes d'implémentation

- Le tiroir est poussé par une marge basse, pas par `bottom` : son conteneur porte aussi le voile, qui doit continuer à couvrir tout l'écran.
- Il porte `duration-300` : sans `saisie:transition-none`, il retombait dans le défaut de P270.01. La garde de TCK-3250 le voit (`role="dialog"` et `SuiviDeLaFenetre`).
- Banc temporaire, retiré : « Voir N biens » de 780 à 828 sans le réglage (clavier à 508), de 444 à 492 avec ; à 360 × 740, de 676 à 724 (clavier à 404), puis de 340 à 388.
