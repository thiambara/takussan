---
id: TCK-3396
title: "Le bandeau « Suppression programmée » revient quand sa première lecture a échoué"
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
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, compte, rgpd, resilience, pistes]
---

## Objectif utilisateur

Une personne dont le compte va être supprimé garde sous les yeux le compte à rebours et l'annulation, même si la première lecture de sa demande a échoué.

## Contexte

Réf : **P286.09** du fichier de pistes. TCK-080 (AC10) veut le bandeau sur toutes les pages ; un échec de lecture valait « aucune demande », et le layout n'est pas rendu de nouveau à la navigation.

## Décision du porteur (déléguée)

> relire en silence : quand le layout n'a pas pu lire la demande de suppression, le navigateur la relit à l'arrivée, puis à chaque changement de page tant qu'aucune lecture n'a réussi, sans minuterie ; le bandeau d'aujourd'hui, avec son compte à rebours et « Annuler la suppression », s'affiche dès qu'une demande non exécutée est lue, et disparaît après une annulation réussie ; tant que l'état reste inconnu, rien ne s'affiche ; aucun texte neuf, et rien ne change quand la lecture du layout réussit

## Delta à produire

- [x] `BandeauDeSuppressionRelu`, monté par le layout quand sa lecture a échoué : relit à l'arrivée, puis à chaque changement de page tant qu'aucune lecture n'a réussi.

## Critères d'acceptation

- [x] AC1 — Lecture du layout en échec, relecture réussie : le bandeau, son compte à rebours et l'annulation.
- [x] AC2 — État inconnu : rien ne s'affiche ; relu au changement de page, plus jamais après une réussite.
- [x] AC3 — Annulation réussie : le bandeau disparaît, même si le layout reste illisible.
- [x] AC4 — Lecture du layout réussie : aucune relecture.

## Hors périmètre

- Annuler depuis la section Sécurité pendant que le layout reste illisible : le bandeau relu ne l'apprend qu'au prochain rendu réussi du layout.

## Notes d'implémentation

- Dans le test, le chemin simulé doit être un abonnement (`useSyncExternalStore`) : React ne rend pas de nouveau un arbre dont les éléments n'ont pas changé, et le changement de page passait inaperçu.
- Ablation : chemin retiré des dépendances, 1 rouge ; garde « déjà lue » retirée, 3 rouges ; `onCancelled` retiré, le cas de l'annulation rougit.
