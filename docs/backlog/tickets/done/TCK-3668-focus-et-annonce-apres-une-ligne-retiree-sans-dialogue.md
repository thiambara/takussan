---
id: TCK-3668
title: "Retirer une ligne ou cocher une tâche rend le focus à la ligne voisine et se dit au lecteur d'écran"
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

Au clavier ou au lecteur d'écran, on coche une tâche ou on retire une ligne, on l'entend, et l'on continue depuis la ligne d'à côté.

## Contexte

Réf : **P306.04** du fichier de pistes. Cinq gestes sans dialogue retirent la ligne qui porte le focus : il tombe sur la page, et rien n'est dit. Suite de TCK-3666, dont l'outil (`focus-de-ligne`) sert ici.

## Décision du porteur

après un retrait ou une tâche cochée, le focus va à la ligne voisine, sur un contrôle qui ne supprime pas (case de la tâche suivante, lien de la recherche, « Renommer » de l'étiquette, la photo elle-même), et sur « Ajouter un garant » pour les garants ; sans voisine, sur un élément stable de la liste ; une phrase courte dans une zone `role="status"` lue seulement : « Tâche marquée faite », « Recherche supprimée », « Étiquette supprimée », « Photo supprimée », « Garant retiré » ; TCK-2589, qui pose le focus sur la croix voisine, ne change pas ici ; tests : un par liste, focus attendu, phrase présente, Entrée répétée → aucune seconde suppression ; textes en fr et en, le wolof portant le texte français

## Contraintes strictes (métier)

- Jamais de focus posé sur un geste qui supprime.
- Le focus que la personne a déjà posé ailleurs pendant l'envoi y reste.
- Wolof en pause : les cinq clés neuves portent en `wo` le texte français.

## Delta à produire

- [x] Tâches (lignes et tableau, « Reporter » du tableau compris, que P306.01 renvoyait ici), recherches sauvegardées, étiquettes de la console, photos, garants.
- [x] Une phrase par geste, `fr` et `en`, dans une zone `role="status"` lue seulement.

## Critères d'acceptation

- [x] AC1 — Par liste : geste au clavier, focus sur le contrôle attendu, phrase dans la zone, Entrée répétée sans second envoi.
- [x] AC2 — Sans voisine, focus sur l'élément stable : pastille active, bouton de l'état vide, onglet du genre, titre des photos.
- [x] AC3 — Refusé : aucune phrase, la ligne reste et garde le focus.

## Hors périmètre

- Les étiquettes d'un client (TCK-2589), inchangées.

## Notes d'implémentation

- Deux mécanismes : `useFocusDemande` cherche la cible après la peinture de la relecture ; `useAnnonce` rend une zone toujours montée, dans un composant qui survit à la liste vide.
- Une photo prend le focus dès son retrait de l'écran, avant la réponse ; sa phrase attend le succès.
- La case d'une tâche porte une seconde liste (`cases-des-taches`) : la fiche (P306.03) vise le bouton d'ouverture, la coche vise la case. Les replis sont communs.
- La liste « Équipements » de la console partage le composant des étiquettes : elle dit aussi « Étiquette supprimée ».
- Le test « une suppression refusée en 409 dit son message » rougissait déjà en local sans ce ticket (cliqué avant la fin de l'envoi) ; il attend maintenant le bouton actif.
- Ablations : sans pose du focus, 8 rouges ; sans la phrase et sans l'examen du focus, ensemble, 8.
