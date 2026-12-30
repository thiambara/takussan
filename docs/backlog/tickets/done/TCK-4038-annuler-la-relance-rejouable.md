---
id: TCK-4038
title: "« Annuler » la relance du lendemain se rejoue après un échec, et ne laisse plus une visite « à relancer » sans relance"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [front, visites, relances, pistes]
---

## Objectif utilisateur

L'agent dont l'annulation a été coupée peut la finir du même message.

## Contexte

Réf : **P350.04** du fichier de pistes. « Annuler » supprimait la tâche puis effaçait le choix : coupé entre les deux, le choix « relancer » restait sans tâche, et empêchait toute relance suivante. TCK-2880 veut les deux.

## Décision du porteur (déléguée)

> « Annuler » de la relance du lendemain efface d'abord le choix de la visite, puis la tâche ; si l'une des deux requêtes échoue, le message d'erreur reste affiché jusqu'à ce qu'on le ferme et porte à nouveau « Annuler », qui ne rejoue que ce qui manque ; une tâche déjà absente (404) compte pour retirée ; « Relance retirée » ne s'affiche qu'une fois les deux faites ; « Passer » ne change pas ; aucun texte neuf ; tests : choix en échec → aucune suppression de tâche, et « Annuler » rejoué fait les deux ; tâche en échec → « Annuler » rejoué ne renvoie que la suppression ; tâche en 404 → « Relance retirée » ; reste : le second « Passer » qui pose une seconde tâche quand l'écriture du choix a échoué à la pose

## Contraintes strictes (métier)

- « Passer » ne change pas.
- Aucun texte neuf.

## Delta à produire

- [x] `useRelanceDuLendemain` : le choix d'abord, la tâche ensuite ; le message d'erreur porte « Annuler », qui ne rejoue que ce qui manque.

## Critères d'acceptation

- [x] AC1 — Choix en échec → aucune suppression ; « Annuler » rejoué fait les deux.
- [x] AC2 — Tâche en échec → « Annuler » rejoué ne renvoie que la suppression.
- [x] AC3 — Tâche en 404 → « Relance retirée ».

## Reste à faire

- le second « Passer » qui pose une seconde tâche quand l'écriture du choix a échoué à la pose

## Hors périmètre

- La relance créée depuis « Et maintenant ? » (P350.03).

## Notes d'implémentation

- Un `id` de toast par essai : le même refus répété reprendrait sinon le toast qu'on vient de fermer (TCK-3495).
- Ablation : mémoire du choix, 404 et bouton du message retirés un à un → rouge chacun.
