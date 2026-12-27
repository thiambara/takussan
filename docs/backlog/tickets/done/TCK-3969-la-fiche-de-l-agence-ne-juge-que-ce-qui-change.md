---
id: TCK-3969
title: "Enregistrer la fiche de l'agence malgré un téléphone ou une description que le formulaire refuserait"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#2-agency"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [front, agence, pistes]
---

## Objectif utilisateur

L'administrateur change le nom de son agence sans devoir corriger d'abord un numéro que l'ouverture de l'agence avait accepté.

## Contexte

Réf : **P343.05** du fichier de pistes. Un seul formulaire porte toutes les sections de la fiche, et son schéma jugeait tous les champs, touchés ou non, plus sévèrement que l'API.

## Décision du porteur (déléguée)

> au front seulement : le numéro d'agrément est borné à 255 caractères, comme l'API ; le téléphone et la description de l'agence ne sont jugés que s'ils diffèrent de la valeur enregistrée, avec les règles et les messages actuels (8 à 20 caractères, 2 000 caractères) dès qu'ils sont modifiés ; le numéro WhatsApp et les autres champs ne changent pas, l'API non plus ; aucun texte neuf ; tests : nom seul modifié sur une agence au double numéro, à l'agrément de 200 caractères ou à la description de 3 000 → un envoi qui ne porte que le nom ; téléphone modifié en une forme invalide → refus ; reste : la forme du téléphone à l'ouverture d'agence par la console, et l'admission ou non de deux numéros dans ce champ

## Delta à produire

- Front : le schéma se déduit de l'agence enregistrée ; téléphone et description n'y sont jugés que modifiés ; agrément à 255.

## Critères d'acceptation

- [x] Deux numéros, agrément de 200 caractères ou description de 3 000, nom seul modifié → un envoi qui ne porte que le nom.
- [x] Téléphone, description ou agrément modifié en une valeur refusée → aucun envoi, message actuel.

## Reste à faire

- la forme du téléphone à l'ouverture d'agence par la console, et l'admission ou non de deux numéros dans ce champ

## Notes d'implémentation

- Schéma d'avant : les trois cas « nom seul modifié » rougissent ; les trois refus sont des témoins.
