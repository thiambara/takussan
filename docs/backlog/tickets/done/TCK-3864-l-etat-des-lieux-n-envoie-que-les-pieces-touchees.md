---
id: TCK-3864
title: "Un état des lieux rempli à deux garde le travail de chacun"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, etat-des-lieux, concurrence, pistes]
---

## Objectif utilisateur

Deux agents remplissent le même état des lieux sans que l'enregistrement de l'un efface les pièces, les notes ou les retenues de l'autre.

## Contexte

Réf : **P330.01** du fichier de pistes. « Pièce suivante » envoyait toutes les pièces telles que l'écran les avait lues, et l'API remplaçait la liste.

## Décision du porteur

> le parcours d'état des lieux n'envoie que les pièces touchées, ajoutées ou retirées, désignées par l'identifiant stable de P330.02 ; l'API écrit cette différence sous verrou et ne touche pas au reste ; les pièces non touchées suivent la relecture à l'écran ; la même pièce changée des deux côtés garde le dernier enregistrement, avec la ligne de P303.09, sans bloquer ; retenues comprises ; tests : A et B sur deux pièces différentes → les deux restent, notes et photos comprises ; à la sortie, une retenue saisie par l'un survit à l'enregistrement d'une autre pièce par l'autre ; pièce ajoutée par l'un pendant la saisie de l'autre → gardée ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `PATCH /api/inventories/{inventory}` : `touched_rooms` (même forme que `rooms`, `id` requis) et `removed_room_ids`, à la place de `rooms`, qui garde son sens pour un autre appelant.
- 422 : `rooms` avec l'une des deux autres clés ; une pièce touchée sans identifiant, ou touchée et retirée ; plus aucune pièce ; plus de 20 pièces une fois la différence posée.
- Réponse inchangée.

## Direction UX / Artistique

La ligne « La valeur enregistrée a changé entre-temps » en tête de la pièce, avec ce que l'autre y a changé. Rien ne bloque.

## Contraintes strictes (métier)

- Retirer une pièce déjà retirée ne change rien et ne rend pas d'erreur.
- Les états d'entrée d'une sortie restent posés par le serveur.

## Delta à produire

- [x] `InventoryUpdateRequest`, `InventoryService::update()` : la différence, posée sous le verrou existant.
- [x] Parcours de terrain : le suivi de la relecture, l'envoi de la seule différence, la ligne d'une pièce changée ailleurs.
- [x] `ListesRemplaceesRecenseesTest` : la route passe des exceptions aux tests à deux lecteurs.

## Critères d'acceptation

- [x] AC1 — A et B sur deux pièces différentes : les deux restent, notes et photos comprises.
- [x] AC2 — Une retenue saisie par l'un survit à l'enregistrement d'une autre pièce par l'autre.
- [x] AC3 — Une pièce ajoutée ailleurs paraît à l'écran, et n'est pas renvoyée.
- [x] AC4 — La même pièce changée des deux côtés garde la saisie, le dit, et s'enregistre.

## Hors périmètre

- L'état général et les notes générales du récapitulatif : des champs simples, le dernier enregistré gagne (ADR-0153 § 3).
- Fusionner deux saisies à l'intérieur d'une même pièce.

## Notes d'implémentation

- Le parcours relit la fiche après chaque enregistrement, réussi ou refusé, sans l'attendre. L'invalidation annule aussi une relecture partie avant l'écriture, qui aurait remis l'ancienne pièce.
- Cette relecture peut arriver avant la réponse du `PATCH`. L'envoi en cours est donc retenu : sans cela, l'écran annonçait à la personne sa propre saisie comme celle d'un autre.
- « Terminée » ne se défait jamais, d'un côté ou de l'autre, et ne compte pas comme un changement à signaler.
- Une pièce retirée ailleurs pendant qu'on la remplit reste à l'écran. L'enregistrer la remet, à la fin de la liste ; la ligne le dit.
- Chacun a retiré les pièces de l'autre : l'API refuse (422), et l'écran revient à la liste enregistrée.
- Hypothèse : la ligne dit ce qui a changé ailleurs, élément par élément. « La valeur enregistrée » d'une pièce entière n'aurait rien appris.
- Ablations : l'API qui ne garde que les pièces reçues, 4 rouges ; l'écran qui ne suit plus la relecture, 4 rouges ; toutes les pièces renvoyées, 11 rouges.
