---
id: TCK-3108
title: "Le participant retiré voit qu'il n'a plus accès au fil, au lieu de le garder ouvert"
status: done
phase: P2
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
tags: [front, temps-reel, messagerie, pistes]
---

## Objectif

Une personne retirée d'un fil ouvert ne voit plus ses messages ni sa saisie : un état le lui dit et la
ramène à la liste.

## Contexte

Réf : **P252.06** du fichier de pistes, `validé` (V7).

`participants.updated` relit le détail, que l'API refuse en 403. React Query garde la dernière réponse,
et `ChatView` ne lisait pas cette erreur.

## Décision du porteur

validé — sur un 403 du détail du fil, remplacer messages et saisie par l'état « Vous n'avez plus accès à cette conversation. » avec un retour à la liste, et vider les requêtes de ce fil du cache

## Delta à produire

- [x] `AccesPerdu.tsx` : `useAccesPerdu` (le 403 du détail, retenu) et l'état.
- [x] `ChatView` rend l'état ou `FilOuvert`, qui est démonté avec ses requêtes et ses abonnements.
- [x] `MessagesPage` donne le retour au bureau aussi (`onQuitter`) ; le widget garde `onBack`.
- [x] Clé `messaging.chat.accesPerdu` en `fr` et `en`. En `wo`, le texte français, à traduire.

## Critères d'acceptation

- [x] AC1 — signal puis 403 : ni message ni saisie, l'état, le bouton « Retour aux conversations ».
- [x] AC2 — messages, contexte et détail du fil ne sont plus dans le cache, et les messages ne sont pas
  relus.
- [x] AC3 — réinvitée, la personne retrouve le fil (`boite.updated`).
- [x] AC4 — au bureau, le retour vide le panneau du fil.

## Hypothèses

- Ouvrir le lien d'un fil auquel on n'a jamais eu accès rend le même état : le détail y répond 403 aussi.
- Un texte en cours de saisie est perdu avec le champ : il ne pouvait plus partir.

## Hors périmètre

- Sans temps réel, le détail ne se relit pas périodiquement : l'état n'arrive qu'à sa prochaine relecture
  (retour de focus une fois périmé, réouverture). Le 403 du relevé des messages ne le déclenche pas.

## Notes d'implémentation

- Avant correctif : 2 rouges.
- Ablations : cache non vidé → 1 rouge ; `boite.updated` non écouté → 1 ; accès perdu lu sur la seule
  erreur → 1.
- La dernière ablation est d'abord restée verte : l'API simulée répondait avant que React rende l'état
  intermédiaire. Vider le détail efface aussi son erreur, et le fil se remontait le temps d'un
  aller-retour. Le test donne donc 60 ms de latence au détail.
