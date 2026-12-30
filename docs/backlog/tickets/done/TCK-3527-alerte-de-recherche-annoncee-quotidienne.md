---
id: TCK-3527
title: "La recherche plein écran annonce une alerte quotidienne"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2497]
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [front, recherche, alertes, pistes]
---

## Objectif utilisateur

Qui crée une alerte depuis la recherche sait à quel rythme elle arrive.

## Contexte

Réf : **P297.07** du fichier de pistes. La phrase promettait un avis « dès qu'une annonce correspond » ; l'alerte naît quotidienne, et la spec exclut l'envoi instantané. Critère accordé : V7.

## Décision du porteur (déléguée)

> la phrase de la recherche plein écran devient « Recevez chaque jour les nouvelles annonces qui correspondent. » (`en` : « Get new matching listings every day. » ; `wo` : le texte français) ; ni le bouton « M'alerter », ni la fréquence, ni le dialogue ne changent ; test : la phrase rendue quand aucun bien ne correspond, sans « dès qu'une annonce »

## Delta à produire

- [x] `search.ecran.alertHint` dans les trois langues.

## Critères d'acceptation

- [x] Aucun bien ne correspond : « Recevez chaque jour les nouvelles annonces qui correspondent. », sans « dès qu'une annonce ».
- [x] Le bouton « M'alerter » ne change pas.

## Notes d'implémentation

- Texte seul : l'ablation est le rouge d'avant correctif.
