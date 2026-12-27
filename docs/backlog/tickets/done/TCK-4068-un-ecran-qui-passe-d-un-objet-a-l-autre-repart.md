---
id: TCK-4068
title: "Un écran qui passe d'un objet à l'autre repart de l'objet affiché"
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-368--état-local-dun-écran-qui-passe-dun-objet-à-lautre-sans-être-remonté"
tags: [front, etat-local, pistes]
---

## Objectif utilisateur

Ce qu'une personne écrit, coche ou lit sur un objet ne se retrouve plus sur le suivant.

## Contexte

Réf : **P368.01**, **P368.02**, **P368.03**, **P368.04**, **P368.05** du fichier de pistes. Cinq écrans gardaient leur saisie, leur erreur ou leur sélection en changeant d'objet : un message pour un bien pouvait partir à l'agent d'un autre, et un bien sorti de la liste était archivé avec le lot.

## Contraintes strictes (métier)

- Correction par la clé du composant, ou en déduisant la sélection de la liste affichée ; aucun effet de remise à zéro.

## Delta à produire

- [x] Clé par objet sur le brouillon de conversation (widget et page Messages), le test de connexion d'une intégration, le pied de la fiche d'une tâche et la carte d'une demande à confirmer.
- [x] `PropertyList` : la sélection du lot se limite aux biens affichés.

## Critères d'acceptation

- [x] AC1 — Un texte tapé pour un bien n'est plus là quand un autre bien est contacté.
- [x] AC2 — Le résultat du test d'une intégration ne se lit pas sous une autre.
- [x] AC3 — L'échec d'une tâche ne se lit pas sous la suivante.
- [x] AC4 — Un bien coché puis sorti de la liste n'est ni archivé ni dépublié avec le lot.
- [x] AC5 — La réponse commencée sur une demande n'apparaît pas sur une autre.

## Hors périmètre

- Les dialogues toujours montés (angle 356).
