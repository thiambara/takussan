---
id: TCK-3965
title: "Changer le seuil d'une alerte aux destinataires partis ne l'envoie pas à tous les administrateurs"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3963]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#65-thresholdalert-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [front, alertes, pistes]
---

## Objectif utilisateur

L'administrateur change le seuil d'une alerte sans changer qui elle prévient, et voit qu'elle ne prévient plus personne.

## Contexte

Réf : **P343.03** du fichier de pistes. Le formulaire retirait du choix les destinataires partis, et envoyait `null`, soit « tous », quand il n'en restait aucun.

## Décision du porteur (déléguée)

> à livrer avec P343.04 ou après elle, jamais avant (l'API refuserait sinon le seuil seul) ; en modification, `recipient_ids` ne part que si la mesure ou le choix des destinataires a été modifié par la personne : changer le seul seuil laisse le choix enregistré intact ; tant que ni l'un ni l'autre n'est touché et que plus aucun choisi n'est possible, le champ dit « Personne », par le texte existant `destinatairesCompte` à zéro, comme le tableau, et l'aide « Sans choix, tous les administrateurs… » ne s'affiche pas ; choisir quelqu'un, ou vider soi-même le choix pour revenir à tous, marche comme aujourd'hui ; aucun texte neuf ; tests : tous partis et seuil changé → `{"threshold":70}` seul ; un parti sur deux et seuil changé → le même corps ; choix modifié → `recipient_ids` envoyé ; le test de TCK-2868 sur le changement de mesure ne change pas ; reste : au changement de mesure, demander un choix au lieu de revenir à tous, et une phrase qui nomme les destinataires partis

## Delta à produire

- Front, formulaire d'alerte : `recipient_ids` ne part que si la mesure ou le choix est touché ; « Personne » quand tous les choisis sont partis, sans l'aide « Sans choix… ».

## Critères d'acceptation

- [x] Tous partis, ou un parti sur deux, seuil changé → `{"threshold":70}` seul.
- [x] Tous partis, rien de touché → « Personne », sans l'aide.
- [x] Quelqu'un choisi, ou le choix vidé par la personne → `recipient_ids` envoyé.
- [x] Le changement de mesure suit toujours TCK-2868, dont le test ne change pas.

## Reste à faire

- au changement de mesure, demander un choix au lieu de revenir à tous, et une phrase qui nomme les destinataires partis

## Notes d'implémentation

- Formulaire d'avant : 3 des 5 tests neufs rougissent ; les deux derniers (choisir, vider) sont des témoins, verts avant comme après.
