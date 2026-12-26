---
id: TCK-3807
title: "Plans de la plateforme : Échap, la croix ou un autre plan demandent avant de jeter la saisie"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Une dizaine de champs d'un plan ne se perdent plus sur une touche Échap.

## Contexte

Réf : **P331.08** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). Le panneau est monté avec une clé par plan, et Échap le fermait où que soit le focus.

## Décision du porteur (déléguée)

> dans le panneau d'un plan, quand un champ est modifié, Échap, la croix, un clic sur un autre plan et « Nouveau plan… » ouvrent d'abord le dialogue existant `DialogueDeSortie` (TCK-2670), avec ses textes : « Rester » garde le plan ouvert et la saisie, « Abandonner les modifications » fait le geste demandé ; « Annuler » ferme sans demander, comme aujourd'hui ; un champ est modifié dès que sa saisie diffère du plan, valeur illisible comprise, et de même pour un plan neuf commencé ; sans modification, aucun dialogue ; aucun dialogue non plus après une création ou une suppression réussie ; fermer ou recharger la page prévient aussi (`useAvertissementDepart`) ; ni le prix, ni la commission, ni leur enregistrement, ni l'API ne changent ; aucun texte neuf ; tests : nom changé puis Échap, puis la croix, puis un autre plan → le dialogue s'ouvre et le panneau reste sur le premier plan avec la saisie ; « Abandonner » → le panneau se ferme, ou l'autre plan s'ouvre ; prix illisible puis Échap → le dialogue s'ouvre ; rien de modifié → passage direct ; « Annuler » → fermeture directe ; reste : les onglets de la page et les liens du menu, qui quittent aussi le panneau et perdent la saisie

## Delta attendu

- [x] `PanneauDuPlan` dit combien de champs sont modifiés (valeur illisible et plan neuf commencé compris) ; Échap et la croix passent par la demande, « Annuler » et une suppression réussie ferment directement.
- [x] `Abonnements` porte la demande (`useDemanderAvant`), que « Nouveau plan… » et les lignes de la table emploient aussi.

## Critères d'acceptation

- [x] Nom changé puis Échap, la croix, un autre plan ou « Nouveau plan… » : « Quitter sans enregistrer ? » ; « Rester » garde le plan et la saisie.
- [x] « Abandonner les modifications » ferme le panneau, ou ouvre l'autre plan ; le focus revient à la ligne du plan fermé.
- [x] Prix illisible, ou plan neuf commencé : le dialogue s'ouvre.
- [x] « Annuler », ou rien de modifié : fermeture directe.
- [x] Fermer ou recharger la page prévient tant qu'un champ est modifié.

## Reste à faire

les onglets de la page et les liens du menu, qui quittent aussi le panneau et perdent la saisie

## Hors périmètre

- Aucun texte neuf ; ni le prix, ni la commission, ni leur enregistrement ne changent.

## Notes d'implémentation

- Ablations, une par une : compte pris sur `modifie` au lieu de la saisie, 2 rouges ; « Annuler » qui demande, 1 ; Échap sans demande, 3 ; « Nouveau plan… » direct, 1 ; autre plan direct, 1.
- La demande vit dans `Abonnements`, au-dessus du panneau : l'en-tête et la table remplacent aussi le plan ouvert.
