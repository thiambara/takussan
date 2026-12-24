---
id: TCK-3411
title: "Cinq confirmations restent ouvertes sur l'échec et disent pourquoi"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, erreurs, accessibilite, pistes, adr-0133]
---

## Objectif utilisateur

Quand un geste confirmé échoue, la raison se lit dans sa confirmation, et l'on réessaie sans rouvrir le menu.

## Contexte

Réf : **P287.06** du fichier de pistes. Ces confirmations se fermaient, que le geste ait réussi ou non, et la raison n'était que dans un toast. Même règle que TCK-3409.

## Décision du porteur (déléguée)

> même règle que P287.03, pour les cinq gestes (dépublier un bien, l'archiver, annuler une invitation d'équipe, effacer les invitations expirées, annuler l'invitation d'un opérateur) : sur l'échec, le dialogue reste ouvert et dit la raison au-dessus de ses boutons, avec les textes d'aujourd'hui, sans toast d'erreur ; il ne se ferme qu'au succès ou sur « Annuler », et l'erreur s'efface au nouvel essai et à la fermeture ; les gestes sans dialogue (dupliquer, changer de statut, publier, relancer) gardent leur toast ; le test qui attend le toast d'erreur est repris

## Delta à produire

- [x] Dépublier et archiver un bien (`useGestesRapides`), annuler une invitation d'équipe et effacer les expirées (`LesInvitations`), annuler l'invitation d'un opérateur (`PageDesOperateurs`) : l'échec se dit dans le dialogue, au-dessus des boutons, qui ne se ferme qu'au succès ou sur le bouton qui renonce.
- [x] Le test qui attendait le toast d'erreur est repris.

## Critères d'acceptation

- [x] AC1 — Un refus par geste : dialogue ouvert, raison dedans, une seule fois, aucun toast.
- [x] AC2 — Le nouvel essai et la fermeture effacent l'erreur.
- [x] AC3 — Dupliquer, changer de statut, publier et relancer gardent leur toast.

## Hors périmètre

- La suppression d'un bien, qui disait déjà son échec sur place : Échap la ferme encore pendant l'envoi.

## Notes d'implémentation

- Hypothèse, comme TCK-3409 : ces dialogues ne se ferment plus pendant l'envoi. Le bouton qui renonce y était déjà inerte, sauf « Conserver » de la page Opérateurs, qui le devient.
- Ablations : la fermeture en vol de nouveau permise, 8 rouges (bien), 1 (effacer les expirées), 1 (opérateur) ; l'effacement à la fermeture retiré, 8 rouges (bien) et 2 (équipe).
