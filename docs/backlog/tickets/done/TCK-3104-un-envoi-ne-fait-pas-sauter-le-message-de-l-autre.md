---
id: TCK-3104
title: "Envoyer un message ne fait plus sauter celui que l'autre vient d'écrire"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-252--fil-de-messagerie-et-temps-réel-face-à-un-participant-retiré-suspendu-ou-reconnecté"
tags: [front, messagerie, pistes]
---

## Objectif

Un message d'autrui écrit entre le dernier relevé et mon envoi s'affiche au relevé suivant.

## Contexte

Réf : **P252.01** du fichier de pistes, `retenu · autonome` (A1).

Le relevé `after_id` repartait du plus grand identifiant du cache. La réponse d'un envoi (102) y entre
aussitôt : le 101 de l'autre n'était plus jamais demandé.

## Delta à produire

- [x] `mergeNewMessages(…, { envoi: true })` : l'envoi se note dans `pages[0].meta.envoyes`, et en
  sort quand une lecture le rend ; la page 0 est triée par identifiant.
- [x] `ancreDuReleve` : le plus grand identifiant lu au serveur, envois exclus.
- [x] `ChatView` donne cette ancre au relevé et à `useFilEnDirect`. La coche et le défilement gardent
  le plus récent à l'écran.

## Critères d'acceptation

- [x] AC1 — 101 d'autrui écrit juste avant mon 102 : au relevé suivant, 100, 101 et 102 sont à l'écran,
  dans l'ordre, puis l'ancre passe à 102.
- [x] AC2 — le premier message envoyé dans un fil vide n'arrête pas le relevé.

## Hors périmètre

- `groupMessagesByDay` et `chronologieDeLaSalle` trient par `created_at`, à la seconde : deux messages
  de la même seconde gardent l'ordre du cache, donc le plus récent d'abord.

## Notes d'implémentation

- Avant correctif : 2 rouges, « Une question » jamais affiché.
- Ablations : le relevé rendu au plus grand identifiant du cache → 2 rouges ; l'ancre `1` d'un fil
  vide retirée → 1.
- L'ancre d'un fil vide qui n'a que mes envois vaut 1, pas 0 : l'API exige `after_id >= 1`.
- `ancreDuReleve` vit hors de `conversations.ts`, que la plupart des tests de `ChatView` remplacent en
  entier.
