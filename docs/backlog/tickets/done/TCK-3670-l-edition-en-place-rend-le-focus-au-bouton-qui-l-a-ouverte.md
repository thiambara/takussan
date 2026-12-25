---
id: TCK-3670
title: "Une édition en place qui se ferme rend le focus au bouton qui l'a ouverte"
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

Au clavier, on renomme, on répond ou on annule, et l'on se retrouve là où l'on était.

## Contexte

Réf : **P306.05** du fichier de pistes. Le champ remplace le bouton qui l'ouvre : à la fermeture, l'élément focalisé quitte la page et le focus tombe sur elle. Même outil que TCK-3668 (`useFocusDemande`).

## Décision du porteur (déléguée)

à la fermeture de l'édition en place, le focus revient au bouton qui l'a ouverte (« Modifier », « Renommer », « Modifier le taux », « Répondre » ou son équivalent), après Entrée, « Enregistrer », Échap ou « Annuler », une fois l'envoi fini si ce bouton est désactivé pendant l'envoi ; un refus laisse l'édition ouverte et le focus dedans ; quand « Supprimer la tâche » laisse place à la confirmation, le focus va sur « Annuler », et « Annuler » le rend à « Supprimer la tâche » ; quatre composants : fiche d'une tâche, étiquettes de la console, taux de commission, réponse à un avis ; aucun texte ni aspect ne change ; tests par composant : enregistré, annulé, refusé, et la confirmation de la tâche

## Contraintes strictes (métier)

- Aucun texte ni aspect ne change.
- Un refus laisse l'édition ouverte et le focus dedans.
- Aucune touche neuve : Échap ne ferme que ce qu'elle fermait déjà (le champ des étiquettes).

## Delta à produire

- [x] Fiche d'une tâche : le titre, et la confirmation de suppression.
- [x] Étiquettes de la console, taux de commission (rangée de la fiche du membre), réponse à un avis.
- [x] Les boutons « Enregistrer », « Annuler » et « Confirmer » de ces éditions gardent le focus pendant l'envoi.

## Critères d'acceptation

- [x] AC1 — Par composant : enregistré, annulé, focus sur le bouton d'ouverture.
- [x] AC2 — Refusé : édition ouverte, focus dedans.
- [x] AC3 — « Supprimer la tâche » mène à « Annuler », qui y ramène ; rien ne part.

## Hors périmètre

- Le taux de commission en disposition `bloc`, qui n'a pas de bouton d'ouverture.

## Notes d'implémentation

- Le taux refusé revient au taux en place, ce qui désactive « Enregistrer » : le focus va au champ, une fois l'envoi fini.
- Dans les étiquettes, React réemploie le nœud d'« Annuler » pour le bouton qui le remplace : le focus n'est pas perdu, il est resté sur un autre geste. D'où `depuis`, comparé à l'élément actif.
- Le titre d'une tâche n'a ni « Annuler » ni Échap propre (Échap ferme la fiche) : seuls Entrée et « Enregistrer » le ferment.
- `AgentCommissionRateField.test.tsx` est passé au harnais (`rendre`, `doublerLApi`), mêmes cas.
- Ablations : sans pose du focus, 12 rouges ; sans `depuis`, 1 (« Annuler » des étiquettes).
