---
id: TCK-3666
title: "À la fermeture d'un dialogue ou d'une fiche dont la ligne est partie, le focus va à la ligne voisine"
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

Au clavier, on supprime une ligne ou on termine une tâche, puis on continue depuis la ligne d'à côté, sans repartir du haut de la page.

## Contexte

Réfs : **P306.02** et **P306.03** du fichier de pistes, à livrer ensemble. base-ui rend le focus au bouton d'ouverture ; quand sa ligne a quitté la liste, le focus tombe sur la page.

## Décision du porteur (déléguée)

- P306.02 : à la fermeture après une suppression réussie, le focus va, par `finalFocus`, à la ligne suivante, sinon à la précédente (une ligne sans contrôle, comme une délégation déjà révoquée, se saute), sinon au bouton de création de la liste s'il est là, sinon au titre de la liste ; dans la ligne voisine, il prend le contrôle qui l'ouvre ou la modifie, ou un geste qui passe par un dialogue, jamais un geste qui supprime sans confirmation ; la voisine se retient avant l'écriture ; le dialogue se ferme toujours après la relecture, comme aujourd'hui ; annulé, le focus revient au bouton d'origine, inchangé ; quatre surfaces : règle d'alerte, rôle d'agence, tâche supprimée depuis sa fiche (repli de P306.03), délégation révoquée ; aucun texte ni aspect ne change ; tests : par surface, ligne supprimée → voisine ; dernière ligne → repli ; annulé → bouton d'origine ; reste : les autres dialogues qui se ferment après une relecture, non relevés
- P306.03 : à la fermeture de la fiche d'une tâche, le focus va, par `finalFocus`, à la ligne d'origine si elle est encore affichée, sinon à celle qui la suivait dans l'ordre de l'écran, sinon à la précédente, sinon à la première pastille de filtre active ; dans la ligne, il prend le bouton qui ouvre la tâche ; si la personne a déjà placé le focus ailleurs dans la page, il y reste ; même règle en panneau et en feuille du bas, et après « Supprimer la tâche » (P306.02, avec lequel elle se livre) ; aucun texte ni aspect ne change ; tests : tâche inchangée → sa ligne ; marquée faite et partie → la voisine ; dernière de la liste → la pastille ; reste : les autres fiches ouvertes depuis une liste

## Contraintes strictes (métier)

- Aucun texte ni aspect ne change. Annulé, le dialogue rend le focus au bouton d'origine.
- Jamais de focus posé sur un geste qui supprime sans confirmation.

## Delta à produire

- [x] Un outil commun : la place d'une ligne relevée avant l'écriture, la voisine, le repli.
- [x] Règle d'alerte, rôle d'agence, délégation révoquée : focus à la fermeture.
- [x] Fiche d'une tâche, panneau et feuille du bas : fermée, marquée faite, supprimée.

## Critères d'acceptation

- [x] AC1 — Par surface : ligne supprimée, focus sur la suivante ; dernière ligne, sur la précédente ; plus de ligne, sur le repli ; annulé, sur le bouton d'origine.
- [x] AC2 — Une délégation déjà révoquée se saute.
- [x] AC3 — Tâche inchangée, focus sur sa ligne ; marquée faite et partie, sur la voisine ; seule de la liste, sur la pastille active.
- [x] AC4 — Panneau non modal : un focus déjà posé ailleurs dans la page y reste.

## Hors périmètre

- Les gestes sans dialogue (P306.04) et l'édition en place (P306.05).

## Reste à faire

- P306.02 : les autres dialogues qui se ferment après une relecture, non relevés
- P306.03 : les autres fiches ouvertes depuis une liste

## Notes d'implémentation

- `finalFocus` donné en fonction force le focus : base-ui ne regarde plus s'il est déjà ailleurs. C'est donc `useFocusFinal` qui le vérifie (AC4).
- `onSuccess` d'une écriture peut précéder la peinture de la relecture : la ligne retirée est encore à l'écran quand base-ui demande la cible. D'où `marquerPartie`, gardé par un test direct ; aucun test d'écran ne le voit.
- La ligne se désigne par un attribut sur son contrôle, pas par une référence : une tâche qui change de groupe est remontée.
- Ablations : focus toujours rendu au déclencheur, 17 rouges ; sans l'examen du focus posé ailleurs, 1 ; sans `marquerPartie`, 2.
