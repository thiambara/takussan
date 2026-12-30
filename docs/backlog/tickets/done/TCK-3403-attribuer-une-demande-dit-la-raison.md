---
id: TCK-3403
title: "Attribuer une demande dit la raison du refus, et l'échec de la liste des collègues"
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
    - "docs/features.md#16-crm--relation-client"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, crm, erreurs, pistes, adr-0133]
---

## Objectif utilisateur

L'administrateur dont l'attribution est refusée sait qu'il doit choisir quelqu'un d'autre, sans quitter le dialogue.

## Contexte

Réf : **P287.04** du fichier de pistes. Le dialogue ne lisait pas l'erreur, et une liste de collègues en panne se lisait comme une liste vide. ADR-0133 § 14, ADR-0032, TCK-3287.

## Delta à produire

- [x] La raison de l'API dans le dialogue, au-dessus des boutons, avec « L’action n’a pas abouti. » en repli, sans toast d'erreur.
- [x] Liste illisible : l'échec est dit, avec « Réessayer », à la place de la liste.
- [x] Tests : un cas par refus, la relecture, et le témoin du succès.

## Critères d'acceptation

- [x] AC1 — Un 422 sous `user_id` : sa raison est lue une seule fois, dans le dialogue, le choix gardé.
- [x] AC2 — Un nouvel essai, un autre choix ou la fermeture efface la raison.
- [x] AC3 — Liste en 500 : alerte et « Réessayer », puis la liste revient.

## Hors périmètre

- Les autres listes de collègues (visites, filtres du bureau).

## Notes d'implémentation

- `ContactLeadsInbox.test.tsx` voulait l'échec dans un toast : il le cherche maintenant dans le dialogue, toujours ouvert.
- Un 5xx sans corps dit le texte commun « Le serveur a rencontré une erreur », plus précis que le repli.
- Ablation : la raison de l'API remplacée par le repli, 1 rouge ; l'échec de la liste non lu, 1 rouge.
