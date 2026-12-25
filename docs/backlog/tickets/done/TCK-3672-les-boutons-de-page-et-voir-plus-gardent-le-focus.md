---
id: TCK-3672
title: "Les boutons de page et « Voir plus » gardent le focus pendant la lecture, et la fin de liste mène à ce qui vient d'arriver"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-306--le-focus-clavier-après-un-geste"
tags: [front, accessibilite, clavier, pistes]
---

## Objectif utilisateur

Au clavier, on tourne les pages sans que le focus quitte le bouton ; quand « Voir plus » a tout lu, on lit la première ligne arrivée.

## Contexte

Réf : **P306.06** du fichier de pistes. Un bouton `disabled` pendant la lecture, ou au bord, perd le focus dans le navigateur ; « Voir plus » qui disparaît aussi.

## Décision du porteur (déléguée)

les boutons de page (« Précédent », « Suivant ») et « Voir plus » gardent le focus, inertes, en `aria-disabled` et d'aspect désactivé, pendant la lecture et au bord, par `focusableWhenDisabled` ; tant qu'il reste des lignes, le focus reste sur « Voir plus » ; quand « Voir plus » épuise la liste et que le focus était sur lui, il va à la première ligne ajoutée, dans l'ordre de l'écran : son bouton d'ouverture, ou la ligne elle-même si elle n'en a pas ; cinq surfaces : historique des notifications, `Pagination` de la console, tâches, fil d'un client, modération ; aucun texte ni aspect ne change ; tests : `Pagination` à la première et à la dernière page, `NotificationsHistory` pendant la lecture (une seconde pression ne lit rien), « Voir plus » épuisé → première ligne ajoutée ; reste : annoncer le changement de page dans l'historique des notifications

## Contraintes strictes (métier)

- Aucun texte ni aspect ne change.
- Inerte veut dire inerte : une seconde pression ne lit rien.

## Delta à produire

- [x] `Pagination` de la console et historique des notifications : `focusableWhenDisabled`.
- [x] « Voir plus » des tâches, du fil d'un client et de la modération : inerte pendant la lecture, puis focus sur la première ligne ajoutée quand la liste est épuisée.

## Critères d'acceptation

- [x] AC1 — À la première et à la dernière page, le bouton pressé garde le focus, en `aria-disabled`.
- [x] AC2 — Notifications : seconde pression pendant la lecture, aucune requête.
- [x] AC3 — « Voir plus » : focus gardé tant qu'il reste des lignes ; épuisé, première ligne ajoutée dans l'ordre de l'écran, par son contrôle ou elle-même.

## Hors périmètre

- Les autres « Voir plus » du produit, non cités par l'entrée (relance des clients, impayés).

## Reste à faire

- annoncer le changement de page dans l'historique des notifications

## Notes d'implémentation

- « Première ajoutée » se lit dans l'ordre de l'écran, pas dans celui de l'API : les tâches sont groupées par échéance.
- Le focus ne part que s'il était sur le bouton à la pression, et s'il n'a pas bougé pendant la lecture.
- jsdom garde le focus sur un bouton `disabled`, Chrome non : les tests jugent l'attribut (`aria-disabled`, pas `disabled`).
- Quatre fichiers de tests disaient `toBeDisabled()` des boutons de page ; ils jugent maintenant `aria-disabled`.
- Ablations : sans pose du focus, 4 rouges ; focus déplacé avant la fin de la liste, 1.
