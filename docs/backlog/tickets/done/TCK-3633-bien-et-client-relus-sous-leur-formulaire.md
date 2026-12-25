---
id: TCK-3633
title: "Corriger la description d'un bien ou la profession d'un client ne renvoie plus que ce champ : le prix qu'un collègue vient de changer reste"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3579]
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-domaines-métier"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, biens, clients, saisie, pistes]
---

## Objectif utilisateur

L'agent qui corrige la description d'un bien, ou la fiche d'un client, n'écrit que ce qu'il a changé. Ce qu'un collègue a enregistré entre-temps reste.

## Contexte

Réf : **P303.04** du fichier de pistes. Les deux formulaires partaient des valeurs reçues au montage et les renvoyaient toutes. Un prix passé de 450 000 à 500 000 pendant la saisie repartait à 450 000, avec une ligne d'historique au nom de la mauvaise personne.

## Décision du porteur

> validé — fiche d'un bien, et fiche client de même : un champ non touché suit la version relue, un champ touché garde la saisie avec la ligne « Reprendre cette valeur » de P303.09, et seules les clés modifiées partent, en gardant les effacements liés au type de bien ; tests : description changée → ni `price` ni `area` dans le corps ; prix changé ailleurs → le champ non touché le montre ; changement de type → effacements conservés ; même garde pour le client

## Delta à produire

- [x] `useFormulaireRelu` : la règle de TCK-3579 pour un formulaire react-hook-form ; la ligne de conflit est portée par les champs partagés `Form*`.
- [x] Fiche d'un bien et fiche d'un client : elles la prennent, et leur corps ne porte que les clés modifiées.

## Critères d'acceptation

- [x] AC1 — Description seule corrigée : ni prix, ni surface, ni adresse, ni équipements dans le corps.
- [x] AC2 — Prix changé ailleurs, non touché : le champ montre le nouveau prix, et il ne repart pas.
- [x] AC3 — Prix touché et changé ailleurs : la saisie reste, la ligne dit la valeur enregistrée, le geste la reprend.
- [x] AC4 — Type changé : les champs que le nouveau type ne justifie plus partent encore à `null`.
- [x] AC5 — Mêmes cas pour la fiche d'un client.

## Hors périmètre

- Les assistants de création, qui ne partent d'aucune lecture.
- En édition d'un bien, « Non précisé » choisi dans une liste de nombres réaffiche l'ancienne valeur, alors que `null` part bien. Le défaut existait avant ce ticket.

## Notes d'implémentation

- Des champs ne disent qu'une chose ensemble (texte d'un lieu et son identifiant ; latitude et longitude) : ils sont gardés, repris et envoyés ensemble. Sinon le quartier de l'un prendrait l'identifiant de l'autre.
- `reset()` sans `keepFieldsRef` réenregistre un champ gardé vide avec la valeur relue : le choix « Non précisé » serait perdu sans bruit.
- Les tests qui affirmaient que tout repart (statut du client, identifiant du référentiel) suivent la nouvelle règle.
- Ablations : anciens formulaires remis, 20 rouges ; sans `keepFieldsRef`, 1 rouge ; sans champs solidaires, 2 rouges.
