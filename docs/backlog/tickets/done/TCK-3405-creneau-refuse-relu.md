---
id: TCK-3405
title: "Un créneau refusé se dit dans le dialogue, et n'est plus proposé"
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
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, visites, erreurs, pistes, adr-0133]
---

## Objectif utilisateur

Le client dont le créneau vient d'être pris le lit dans le dialogue, et choisit parmi les heures encore libres.

## Contexte

Réf : **P287.05** du fichier de pistes. ADR-0133 § 14 ; TCK-2586 a déjà écrit la conduite pour `visit.slot_overlap` (l'erreur près de l'heure, les créneaux relus).

## Delta à produire

- [x] « Proposer un autre créneau » dit tout refus dans le dialogue, au-dessus des boutons, sans toast d'erreur.
- [x] Sur `visit.slot_overlap`, la grille du jour est relue et l'heure désélectionnée.
- [x] Tests : créneau pris, autre refus, témoin du succès.

## Critères d'acceptation

- [x] AC1 — Après `visit.slot_overlap`, une seconde lecture part, le créneau est désactivé et rien n'est choisi.
- [x] AC2 — Un autre refus garde l'heure choisie et ne relit rien.
- [x] AC3 — Une autre heure, un autre jour ou un nouvel essai efface la raison.

## Hors périmètre

- La relecture de la grille quand sa lecture échoue (aucun « Réessayer » dans ce dialogue).

## Notes d'implémentation

- La grille repasse par l'attente pendant la relecture : gardée à l'écran, elle offrirait encore le créneau refusé.
- `GET …/visit-slots` n'a aucun en-tête de cache dans ses routes : la seconde lecture atteint le serveur.
- Ablation : la relecture retirée, 1 rouge ; l'heure gardée, 1 rouge.
